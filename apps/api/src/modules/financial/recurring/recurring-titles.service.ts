import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate, toDbDate, todayInBrazil } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { AuditService } from '../../platform/index.ts';
import { CardsService } from '../cards/cards.service.ts';
import { CategoriesService } from '../categories/categories.service.ts';
import { ContactsService } from '../contacts/contacts.service.ts';
import type { CompanyTarget } from '../registry.ts';
import { dueDateAfter, invoiceDueDate, monthsBetween } from '../titles/installments.ts';
import { lockTitles } from '../titles/title-lock.ts';

/** Com quantos dias de antecedência o título de cada mês aparece. Cobre o mês corrente inteiro. */
export const DAYS_AHEAD = 30;

export interface NewRecurringTitle {
  id: string;
  categoryId: string;
  amount: Prisma.Decimal;
  description: string;
  /** Primeiro vencimento ou, no cartão, a data da primeira compra. */
  startDate: string;
  contactId: string | null;
  cardId: string | null;
}

const RELATED = {
  category: { select: { id: true, name: true } },
  contact: { select: { id: true, name: true } },
  card: { select: { id: true, name: true } },
  ownerPay: { select: { personId: true } },
} satisfies Prisma.RecurringTitleInclude;

type WithRelated = Prisma.RecurringTitleGetPayload<{ include: typeof RELATED }>;

/**
 * Contas fixas. Não há tarefa agendada: quem lê os títulos ou o resultado chama antes `createDue`,
 * que cria os que faltam.
 */
@Injectable()
export class RecurringTitlesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(CategoriesService) private readonly categories: CategoriesService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(CardsService) private readonly cards: CardsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** As que ainda se repetem, da mais próxima para a mais distante. */
  list(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      await this.createDue(tx, tenantId, companyId);
      const items = await tx.recurringTitle.findMany({
        where: { tenantId, companyId, endedAt: null },
        include: RELATED,
        orderBy: [{ nextDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
      return items.map(toView);
    });
  }

  /** As contas fixas de despesa em vigor, sem o salário do dono, que a meta soma à parte. */
  monthlyExpenses(tx: TenantTransaction, tenantId: string, companyId: string) {
    return tx.recurringTitle.findMany({
      where: { tenantId, companyId, kind: 'EXPENSE', endedAt: null, ownerPay: null },
      select: { description: true, amount: true },
    });
  }

  /** O que se paga todo mês a cada pessoa do cadastro, pelo `id` dela. */
  async monthlyExpensesByContact(tx: TenantTransaction, tenantId: string, companyId: string) {
    const rows = await tx.recurringTitle.groupBy({
      by: ['contactId'],
      where: { tenantId, companyId, kind: 'EXPENSE', endedAt: null, contactId: { not: null } },
      _sum: { amount: true },
    });
    return new Map(rows.map(({ contactId, _sum }) => [contactId!, _sum.amount!]));
  }

  /**
   * Cria os títulos das contas fixas até `DAYS_AHEAD` dias à frente, com os atrasados desde a última
   * leitura. A linha da conta fixa fica bloqueada até o fim da transação: quem chega junto espera
   * e já a encontra em dia.
   */
  async createDue(tx: TenantTransaction, tenantId: string, companyId: string) {
    const limit = toDbDate(todayInBrazil());
    limit.setUTCDate(limit.getUTCDate() + DAYS_AHEAD);
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM recurring_title
      WHERE tenant_id = ${tenantId}::uuid AND company_id = ${companyId}::uuid
        AND ended_at IS NULL AND next_date <= ${fromDbDate(limit)}::date
      ORDER BY id FOR UPDATE`;
    if (rows.length === 0) return;
    const items = await tx.recurringTitle.findMany({
      where: { tenantId, id: { in: rows.map(({ id }) => id) } },
      include: { card: true },
    });
    for (const item of items) {
      const start = fromDbDate(item.startDate);
      const { categoryId, kind, amount, description, contactId, cardId, createdBy, card } = item;
      const titles: Prisma.FinancialTitleCreateManyInput[] = [];
      let months = monthsBetween(start, fromDbDate(item.nextDate));
      let date = dueDateAfter(start, months);
      while (date <= fromDbDate(limit)) {
        titles.push({
          ...{ tenantId, companyId, categoryId, kind, amount, description, contactId, cardId },
          id: randomUUID(),
          recurringTitleId: item.id,
          competenceDate: toDbDate(date),
          dueDate: toDbDate(card ? invoiceDueDate(date, card) : date),
          createdBy,
        });
        months += 1;
        date = dueDateAfter(start, months);
      }
      await tx.financialTitle.createMany({ data: titles });
      await tx.recurringTitle.update({
        where: { tenantId_id: { tenantId, id: item.id } },
        data: { nextDate: toDbDate(date) },
      });
    }
  }

  /** Repetir o pedido com o mesmo `id` e os mesmos dados não cria outra. */
  create(target: CompanyTarget, data: NewRecurringTitle) {
    return retryOnDuplicate('RecurringTitle', () =>
      this.database.withTenant(target.tenantId, (tx) => this.createIn(tx, target, data)),
    );
  }

  /** Como `create`, dentro de uma transação já aberta. */
  async createIn(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    data: NewRecurringTitle,
  ) {
    await this.companies.requireCompany(tx, tenantId, companyId);
    const existing = await tx.recurringTitle.findUnique({
      where: { tenantId_id: { tenantId, id: data.id } },
      include: RELATED,
    });
    if (existing) {
      if (existing.companyId === companyId && isSame(existing, data)) return toView(existing);
      throw new ConflictException(
        'Esta conta fixa já foi gravada com outros dados. Atualize a página para conferir.',
      );
    }
    const { categoryId, contactId, cardId } = data;
    const { kind } = await this.categories.requireActive(tx, tenantId, companyId, categoryId);
    if (contactId) {
      await this.contacts.requireParty(tx, tenantId, companyId, contactId, kind);
    }
    if (cardId) {
      if (kind !== 'EXPENSE') {
        throw new BadRequestException('O cartão de crédito só vale para saídas.');
      }
      const card = await this.cards.requireCard(tx, { tenantId, companyId }, cardId);
      const dueDate = invoiceDueDate(data.startDate, card);
      await this.cards.requireUsable(tx, { tenantId, companyId }, cardId, dueDate);
    }
    const startDate = toDbDate(data.startDate);
    const created = { startDate, nextDate: startDate, createdBy: userId };
    await tx.recurringTitle.create({
      data: { ...data, ...created, tenantId, companyId, kind },
    });
    await this.audit.record(tx, {
      tenantId,
      userId,
      action: 'RECURRING_TITLE_CREATED',
      subjectId: data.id,
    });
    await this.createDue(tx, tenantId, companyId);
    return toView(await requireRecurring(tx, { tenantId, companyId }, data.id));
  }

  /** Vale para os títulos que ainda não foram criados. Repetir não muda nada. */
  changeAmount(target: CompanyTarget, id: string, amount: Prisma.Decimal) {
    const { tenantId, userId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      const item = await lockRecurring(tx, target, id);
      requireNotSalary(item);
      if (item.endedAt) throw new ConflictException('Esta conta fixa já foi encerrada.');
      if (item.amount.equals(amount)) return toView(item);
      // Os meses que já deviam existir ficam com o valor antigo.
      await this.createDue(tx, tenantId, target.companyId);
      await tx.recurringTitle.update({
        where: { tenantId_id: { tenantId, id } },
        data: { amount },
      });
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: 'RECURRING_TITLE_CHANGED',
        subjectId: id,
      });
      return toView(await requireRecurring(tx, target, id));
    });
  }

  /**
   * Para de repetir e cancela os títulos sem pagamento com data depois de hoje. Os de hoje e os
   * vencidos continuam em aberto. Repetir não muda nada.
   */
  end(target: CompanyTarget, id: string) {
    return this.database.withTenant(target.tenantId, async (tx) => {
      requireNotSalary(await lockRecurring(tx, target, id));
      return this.endIn(tx, target, id);
    });
  }

  /** Como `end`, dentro de uma transação já aberta. */
  async endIn(tx: TenantTransaction, target: CompanyTarget, id: string) {
    const { tenantId, companyId, userId } = target;
    const item = await lockRecurring(tx, target, id);
    if (item.endedAt) return toView(item);
    await this.createDue(tx, tenantId, companyId);
    const findUpcoming = () =>
      tx.financialTitle.findMany({
        where: {
          tenantId,
          companyId,
          recurringTitleId: id,
          competenceDate: { gt: toDbDate(todayInBrazil()) },
          cancellation: null,
          settlements: { none: { reversal: null } },
        },
        select: { id: true },
      });
    const ids = (await findUpcoming()).map((title) => title.id);
    await lockTitles(tx, tenantId, ids);
    // Lê de novo: um pagamento pode ter terminado durante a espera.
    await tx.financialTitleCancellation.createMany({
      data: (await findUpcoming()).map((title) => ({
        tenantId,
        titleId: title.id,
        reason: 'Conta fixa encerrada',
        createdBy: userId,
      })),
    });
    await tx.recurringTitle.update({
      where: { tenantId_id: { tenantId, id } },
      data: { endedAt: new Date() },
    });
    await this.audit.record(tx, {
      tenantId,
      userId,
      action: 'RECURRING_TITLE_ENDED',
      subjectId: id,
    });
    return toView(await requireRecurring(tx, target, id));
  }
}

async function requireRecurring(
  tx: TenantTransaction,
  { tenantId, companyId }: Omit<CompanyTarget, 'userId'>,
  id: string,
) {
  const item = await tx.recurringTitle.findFirst({
    where: { tenantId, companyId, id },
    include: RELATED,
  });
  if (!item) throw new NotFoundException('Conta fixa não encontrada.');
  return item;
}

/** Lê a conta fixa depois de esperar outra mudança dela terminar. */
async function lockRecurring(tx: TenantTransaction, target: CompanyTarget, id: string) {
  await tx.$queryRaw`
    SELECT id FROM recurring_title
    WHERE tenant_id = ${target.tenantId}::uuid AND id = ${id}::uuid FOR UPDATE`;
  return requireRecurring(tx, target, id);
}

/** O salário do dono segue o cadastro dele: mudar só aqui deixaria a meta e os encargos errados. */
function requireNotSalary({ ownerPay }: WithRelated) {
  if (!ownerPay) return;
  throw new ConflictException('Mude o seu salário no seu cadastro, em Colaboradores.');
}

const isSame = (item: WithRelated, data: NewRecurringTitle): boolean =>
  item.categoryId === data.categoryId &&
  item.contactId === data.contactId &&
  item.cardId === data.cardId &&
  item.amount.equals(data.amount) &&
  item.description === data.description &&
  fromDbDate(item.startDate) === data.startDate;

function toView({ category, contact, card, ...item }: WithRelated) {
  return {
    id: item.id,
    kind: item.kind,
    amount: moneyToJson(item.amount),
    description: item.description,
    startDate: fromDbDate(item.startDate),
    nextDate: fromDbDate(item.nextDate),
    ended: item.endedAt !== null,
    category,
    contact,
    card,
  };
}
