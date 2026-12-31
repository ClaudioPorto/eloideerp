import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate, toDbDate, todayInBrazil } from '../../../shared/time/civil-date.ts';
import { CompaniesService, currentProfile } from '../../enterprise/index.ts';
import {
  CategoriesService,
  type CompanyTarget,
  ContactsService,
  type OwnerData,
  RecurringTitlesService,
  SalesService,
} from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { currentDas } from '../hourly-rate/rules.ts';
import {
  chargesToView,
  hasDasIn,
  monthAfter,
  nextPayDate,
  ownerPayOf,
  type ReserveKind,
  reservesToAdd,
} from './owner-pay.ts';

export interface SalaryData {
  /** Salário do dono: quanto quer para si, além das contas do mês. */
  monthlyIncome: Prisma.Decimal;
  daysPerMonth: number;
}

export interface OwnerPayData extends SalaryData {
  payDay: number;
  owner: OwnerData;
}

export interface ReserveUse {
  id: string;
  kind: ReserveKind;
  amount: Prisma.Decimal;
  date: string;
  /** De onde o pagamento saiu. Nulo só devolve o valor ao dinheiro disponível. */
  accountId: string | null;
}

type Scope = Pick<CompanyTarget, 'tenantId' | 'companyId'>;

/** Categorias que o sistema cria para cada despesa aparecer separada nos relatórios. */
const PARENT_CATEGORY = 'Salário e encargos do dono';
const SALARY_CATEGORY = 'Salário do dono';
const RESERVES: Record<ReserveKind, { name: string; category: string }> = {
  THIRTEENTH: { name: '13º salário', category: '13º do dono' },
  VACATION: { name: 'Férias', category: 'Férias do dono' },
  DAS: { name: 'DAS do MEI', category: 'DAS do MEI' },
};
const MAX_DESCRIPTION = 140;
const LIST_LIMIT = 50;
const ZERO = new Prisma.Decimal(0);

const RELATED = { recurringTitle: true } satisfies Prisma.OwnerPayInclude;

/** Uma saída cuja despesa foi estornada não conta: o dinheiro voltou para a reserva. */
const VALID = {
  OR: [{ expenseEntryId: null }, { expenseEntry: { reversal: null } }],
} satisfies Prisma.ReserveMovementWhereInput;

/**
 * O dono do MEI como colaborador. O salário vira uma conta a pagar todo mês e, no mesmo dia, o
 * sistema reserva o 13º, as férias e o DAS. A reserva não muda de conta: ela só diz quanto do saldo
 * já tem dono. Não há tarefa agendada: quem lê guarda antes o que já venceu.
 */
@Injectable()
export class OwnerPayService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(CategoriesService) private readonly categories: CategoriesService,
    @Inject(RecurringTitlesService) private readonly recurring: RecurringTitlesService,
    @Inject(SalesService) private readonly sales: SalesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  get(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      return this.#read(tx, { tenantId, companyId });
    });
  }

  /** Cadastra ou muda o dono, o salário e o dia. Repetir com os mesmos dados não muda nada. */
  set(target: CompanyTarget, { payDay, owner, ...salary }: OwnerPayData) {
    const { tenantId, companyId } = target;
    return this.contacts.refusingRepeated(
      // Dois primeiros cadastros ao mesmo tempo: o segundo passa a ser uma mudança.
      retryOnDuplicate('OwnerPay', () =>
        this.database.withTenant(tenantId, async (tx) => {
          await this.companies.requireCompany(tx, tenantId, companyId);
          if (!(await isMeiNow(tx, target))) {
            throw new ConflictException('Por enquanto, este cadastro é só para o dono de um MEI.');
          }
          const current = await this.#lock(tx, target);
          const personId = await this.contacts.saveOwner(tx, target, owner, current?.personId);
          await this.#saveSalary(tx, target, salary);
          await this.#schedule(tx, target, current, {
            ...{ personId, payDay, salary: salary.monthlyIncome },
          });
          return this.#read(tx, target);
        }),
      ),
    );
  }

  /** Só o salário e os dias, como o app faz. O pagamento do mês acompanha. */
  async changeSalary(tx: TenantTransaction, target: CompanyTarget, data: SalaryData) {
    const current = await this.#lock(tx, target);
    await this.#saveSalary(tx, target, data);
    if (!current) return;
    const { personId, payDay } = current;
    await this.#schedule(tx, target, current, { personId, payDay, salary: data.monthlyIncome });
  }

  /** Tira dinheiro da reserva. Repetir o pedido com o mesmo `id` não tira de novo. */
  use(target: CompanyTarget, data: ReserveUse) {
    const { tenantId, companyId, userId } = target;
    const { id, kind, amount, date, accountId } = data;
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const current = await this.#lock(tx, target);
      if (!current) throw new ConflictException('Cadastre antes o seu salário.');
      const existing = await tx.reserveMovement.findUnique({
        where: { tenantId_id: { tenantId, id } },
      });
      if (existing) {
        const isSame =
          existing.companyId === companyId &&
          existing.kind === kind &&
          existing.amount.equals(amount.negated()) &&
          fromDbDate(existing.movedOn) === date &&
          (existing.expenseEntryId === null) === (accountId === null);
        if (isSame) return this.#read(tx, target);
        throw new ConflictException('Isto já foi gravado. Atualize a página para conferir.');
      }
      const saved = (await balancesOf(tx, target))[kind] ?? ZERO;
      if (amount.gt(saved)) {
        throw new ConflictException(
          `A reserva de ${RESERVES[kind].name} tem R$ ${saved.toFixed(2).replace('.', ',')}. Informe até este valor.`,
        );
      }
      const expenseEntryId = accountId && (await this.#pay(tx, target, current.personId, data));
      await tx.reserveMovement.create({
        data: {
          ...{ tenantId, id, companyId, kind, expenseEntryId, createdBy: userId },
          ...{ amount: amount.negated(), movedOn: toDbDate(date) },
        },
      });
      const action = accountId ? 'RESERVE_USED' : 'RESERVE_RELEASED';
      await this.audit.record(tx, { tenantId, userId, action, subjectId: id });
      return this.#read(tx, target);
    });
  }

  /** O pagamento feito com a reserva é uma despesa como as outras. O DAS não é pago ao dono. */
  async #pay(
    tx: TenantTransaction,
    target: CompanyTarget,
    personId: string,
    { id, kind, amount, date, accountId }: ReserveUse,
  ) {
    const { name, category } = RESERVES[kind];
    const categoryId = await this.categories.findOrCreateExpense(
      tx,
      target,
      category,
      PARENT_CATEGORY,
    );
    await this.sales.requireNew(tx, target.tenantId, id);
    const payment = { when: 'NOW', accountId: accountId! } as const;
    await this.sales.recordPurchase(
      tx,
      target,
      { id, categoryId, amount, purchaseDate: date, payment },
      { contactId: kind === 'DAS' ? null : personId, description: name },
    );
    return id;
  }

  async #saveSalary(tx: TenantTransaction, target: CompanyTarget, data: SalaryData) {
    const { tenantId, companyId, userId } = target;
    const where = { tenantId_companyId: { tenantId, companyId } };
    const current = await tx.driverGoal.findUnique({ where });
    const isSame =
      current?.monthlyIncome.equals(data.monthlyIncome) &&
      current.daysPerMonth === data.daysPerMonth;
    if (isSame) return;
    await tx.driverGoal.upsert({ where, create: { ...data, tenantId, companyId }, update: data });
    const action = 'DRIVER_GOAL_CHANGED';
    await this.audit.record(tx, { tenantId, userId, action, subjectId: companyId });
  }

  /**
   * Acerta a conta a pagar do salário. Uma mudança vale já para o próximo pagamento; o que venceu ou
   * foi pago fica como estava, e o mês dele não é cobrado de novo.
   */
  async #schedule(
    tx: TenantTransaction,
    target: CompanyTarget,
    current: Prisma.OwnerPayGetPayload<{ include: typeof RELATED }> | null,
    { personId, payDay, salary }: { personId: string; payDay: number; salary: Prisma.Decimal },
  ) {
    const { tenantId, companyId, userId } = target;
    const active = current?.recurringTitle?.endedAt === null ? current.recurringTitle : null;
    const isSame =
      current?.personId === personId &&
      current.payDay === payDay &&
      (active ? active.amount.equals(salary) : salary.isZero());
    if (isSame) return;
    const today = todayInBrazil();
    let salaryFrom = current ? fromDbDate(current.salaryFrom) : `${today.slice(0, 7)}-01`;
    if (active) {
      await this.recurring.endIn(tx, target, active.id);
      const { _max } = await tx.financialTitle.aggregate({
        where: { tenantId, recurringTitleId: active.id, cancellation: null },
        _max: { competenceDate: true },
      });
      if (_max.competenceDate) salaryFrom = `${monthAfter(fromDbDate(_max.competenceDate))}-01`;
    }
    let recurringTitleId: string | null = null;
    if (salary.gt(0)) {
      const { name } = await this.contacts.requireCollaborator(tx, tenantId, companyId, personId);
      recurringTitleId = randomUUID();
      await this.recurring.createIn(tx, target, {
        ...{ id: recurringTitleId, amount: salary, contactId: personId, cardId: null },
        categoryId: await this.categories.findOrCreateExpense(
          tx,
          target,
          SALARY_CATEGORY,
          PARENT_CATEGORY,
        ),
        description: `Salário de ${name}`.slice(0, MAX_DESCRIPTION),
        startDate: nextPayDate(salaryFrom.slice(0, 7), payDay, today),
      });
    }
    const reserveMonth = current ? fromDbDate(current.nextReserveOn) : today;
    const data = {
      ...{ personId, payDay, recurringTitleId, salaryFrom: toDbDate(salaryFrom) },
      nextReserveOn: toDbDate(nextPayDate(reserveMonth.slice(0, 7), payDay, today)),
    };
    await tx.ownerPay.upsert({
      where: { tenantId_companyId: { tenantId, companyId } },
      create: { tenantId, companyId, ...data },
      update: data,
    });
    const action = 'OWNER_PAY_CHANGED';
    await this.audit.record(tx, { tenantId, userId, action, subjectId: companyId });
  }

  /** Uma mudança por vez em cada empresa, já com as reservas em dia. */
  async #lock(tx: TenantTransaction, { tenantId, companyId }: Scope) {
    await tx.$queryRaw`
      SELECT company_id FROM owner_pay
      WHERE tenant_id = ${tenantId}::uuid AND company_id = ${companyId}::uuid FOR UPDATE`;
    const where = { tenantId_companyId: { tenantId, companyId } };
    const current = await tx.ownerPay.findUnique({ where, include: RELATED });
    if (!current) return null;
    const nextReserveOn = await this.#reserveDue(tx, current);
    return { ...current, nextReserveOn };
  }

  /** Guarda os encargos de cada dia de pagamento que já chegou. Exige a linha bloqueada. */
  async #reserveDue(
    tx: TenantTransaction,
    { tenantId, companyId, payDay, nextReserveOn }: Prisma.OwnerPayGetPayload<object>,
  ): Promise<Date> {
    const today = todayInBrazil();
    let next = fromDbDate(nextReserveOn);
    if (next > today) return nextReserveOn;
    const scope = { tenantId, companyId };
    const { monthlyIncome } = await tx.driverGoal.findUniqueOrThrow({
      where: { tenantId_companyId: scope },
    });
    const bills = await this.recurring.monthlyExpenses(tx, tenantId, companyId);
    const reservesDas = !hasDasIn(bills) && (await isMeiNow(tx, scope));
    const saved = await balancesOf(tx, scope);
    const movements: Prisma.ReserveMovementCreateManyInput[] = [];
    for (; next <= today; next = nextPayDate(monthAfter(next), payDay, next)) {
      const das = reservesDas ? await currentDas(tx, next) : null;
      for (const [kind, amount] of reservesToAdd(monthlyIncome, das, saved)) {
        saved[kind] = (saved[kind] ?? ZERO).plus(amount);
        movements.push({ ...scope, id: randomUUID(), kind, amount, movedOn: toDbDate(next) });
      }
    }
    await tx.reserveMovement.createMany({ data: movements });
    const updated = await tx.ownerPay.update({
      where: { tenantId_companyId: scope },
      data: { nextReserveOn: toDbDate(next) },
    });
    return updated.nextReserveOn;
  }

  async #read(tx: TenantTransaction, { tenantId, companyId }: Scope) {
    const scope = { tenantId, companyId };
    const where = { tenantId_companyId: scope };
    const due = await tx.ownerPay.findUnique({ where, select: { nextReserveOn: true } });
    if (due && fromDbDate(due.nextReserveOn) <= todayInBrazil()) await this.#lock(tx, scope);
    await this.recurring.createDue(tx, tenantId, companyId);

    const current = await tx.ownerPay.findUnique({
      where,
      include: { ...RELATED, person: { include: { collaborator: true } } },
    });
    const pay = await ownerPayOf(tx, scope);
    const bills = await this.recurring.monthlyExpenses(tx, tenantId, companyId);
    const saved = await balancesOf(tx, scope);
    // O DAS muda com o salário mínimo: vale o do dia em que será guardado.
    const das =
      current && pay?.charges.das && !hasDasIn(bills)
        ? await currentDas(tx, fromDbDate(current.nextReserveOn))
        : null;
    const upcoming = current && pay ? reservesToAdd(pay.salary, das, saved) : [];
    const movements = await tx.reserveMovement.findMany({
      where: scope,
      include: { expenseEntry: { select: { reversal: { select: { entryId: true } } } } },
      orderBy: [{ movedOn: 'desc' }, { createdAt: 'desc' }, { kind: 'asc' }],
      take: LIST_LIMIT,
    });
    const active = current?.recurringTitle?.endedAt === null ? current.recurringTitle : null;
    const person = current?.person;
    return {
      isMei: await isMeiNow(tx, scope),
      owner: person
        ? {
            ...{ id: person.id, name: person.name, document: person.document },
            ...{ phone: person.phone, specialty: person.collaborator?.specialty ?? null },
          }
        : null,
      salary: pay && moneyToJson(pay.salary),
      daysPerMonth: pay && pay.daysPerMonth,
      payDay: current?.payDay ?? null,
      charges: pay && { ...chargesToView(pay.charges), isDasInBills: hasDasIn(bills) },
      salaryTitle: active && { id: active.id, nextDate: fromDbDate(active.nextDate) },
      nextReserve: current && {
        date: fromDbDate(current.nextReserveOn),
        amount: moneyToJson(sum(upcoming.map(([, amount]) => amount))),
      },
      reserves: KINDS.map((kind) => ({ kind, amount: moneyToJson(saved[kind] ?? ZERO) })),
      reserved: moneyToJson(sum(Object.values(saved))),
      movements: movements.map(({ id, kind, amount, movedOn, expenseEntryId, expenseEntry }) => ({
        ...{ id, kind, amount: moneyToJson(amount), date: fromDbDate(movedOn) },
        ...{ entryId: expenseEntryId, undone: Boolean(expenseEntry?.reversal) },
      })),
    };
  }
}

const KINDS = Object.keys(RESERVES) as ReserveKind[];

const sum = (amounts: Prisma.Decimal[]) => amounts.reduce((total, next) => total.plus(next), ZERO);

const isMeiNow = async (tx: TenantTransaction, { tenantId, companyId }: Scope) =>
  (await currentProfile(tx, tenantId, companyId))?.framework === 'MEI';

/** Quanto há guardado para cada encargo. */
async function balancesOf(tx: TenantTransaction, { tenantId, companyId }: Scope) {
  const groups = await tx.reserveMovement.groupBy({
    by: ['kind'],
    where: { tenantId, companyId, ...VALID },
    _sum: { amount: true },
  });
  const saved: Partial<Record<ReserveKind, Prisma.Decimal>> = {};
  for (const { kind, _sum } of groups) saved[kind] = _sum.amount ?? ZERO;
  return saved;
}
