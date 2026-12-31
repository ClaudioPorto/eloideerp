import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import type { TenantTransaction } from '../../../shared/database/database.service.ts';
import {
  CategoriesService,
  type CompanyTarget,
  type InstallmentPlan,
  isOver,
  progressOf,
  RecurringTitlesService,
  WITH_NEXT_UNPAID,
} from '../../financial/index.ts';
import type { ExtraCost } from './vehicle-costs.ts';

export interface BillData {
  /** Conta fixa que já existe, como a API a devolveu. */
  recurringTitleId?: string | undefined;
  /** Primeira que ainda não foi paga. */
  nextDueDate: string;
  /** Nulo repete sem limite. */
  installments: InstallmentPlan | null;
}

export type ExtraCostData = Omit<ExtraCost, 'isFinancing'> & {
  /** Só guardado, sem entrar em conta nenhuma. Sem o campo, fica como está. */
  financedAmount?: Prisma.Decimal | null | undefined;
  /** Sem o campo, a conta de mesmo nome continua como está: é o que manda um app antigo. */
  bill?: BillData | null | undefined;
};

export const WITH_BILL = {
  recurringTitle: { include: WITH_NEXT_UNPAID },
} satisfies Prisma.VehicleExtraCostInclude;

type StoredExtra = Prisma.VehicleExtraCostGetPayload<{ include: typeof WITH_BILL }>;

/** Se a conta fixa parou, passou da última parcela ou já teve todas pagas. */
function isFinished(recurringTitle: NonNullable<StoredExtra['recurringTitle']>): boolean {
  const { installments } = progressOf(recurringTitle);
  return (
    isOver(recurringTitle) || (installments !== null && installments.paid >= installments.total)
  );
}

/** Contas do veículo em vigor. A que acabou ou parou de repetir no Financeiro já não custa nada. */
export const extraCostsOf = (stored: StoredExtra[]) =>
  stored
    .filter(({ recurringTitle }) => !recurringTitle || !isFinished(recurringTitle))
    .map(({ name, amount, period, financedAmount, recurringTitle }) => ({
      ...{ name, period, financedAmount },
      // Quem muda o valor no Financeiro muda aqui também.
      amount: recurringTitle?.amount ?? amount,
      isFinancing: Boolean(recurringTitle?.installments),
      bill: recurringTitle && {
        recurringTitleId: recurringTitle.id,
        ...progressOf(recurringTitle),
      },
    }));

type CurrentExtra = ReturnType<typeof extraCostsOf>[number];

/** Categorias que o sistema cria para cada despesa aparecer separada nos relatórios. */
const PARENT_CATEGORY = 'Contas do veículo';
const FINANCING_CATEGORY = 'Financiamento do veículo';
const MAX_DESCRIPTION = 140;

/** As contas de todo mês do veículo como contas fixas do Financeiro. */
@Injectable()
export class VehicleBillsService {
  constructor(
    @Inject(CategoriesService) private readonly categories: CategoriesService,
    @Inject(RecurringTitlesService) private readonly recurring: RecurringTitlesService,
  ) {}

  /**
   * Grava a lista inteira de novo e acerta as contas fixas: cria as novas, troca as que mudaram e
   * para as que saíram. Devolve se algo mudou. Repetir com os mesmos dados não muda nada.
   */
  async save(
    tx: TenantTransaction,
    target: CompanyTarget,
    vehicle: { id: string; name: string; extraCosts: StoredExtra[] },
    extras: ExtraCostData[],
  ): Promise<boolean> {
    const { tenantId, companyId } = target;
    const current = extraCostsOf(vehicle.extraCosts);
    const pairs = matchExtras(extras, current);
    const isSame =
      extras.length === current.length &&
      pairs.every(
        ({ next, before }, index) =>
          before !== undefined && before === current[index] && isSameExtra(next, before),
      );
    if (isSame) return false;

    const kept = new Set(pairs.map(({ before }) => before));
    for (const extra of current) {
      if (extra.bill && !kept.has(extra)) {
        await this.recurring.endIn(tx, target, extra.bill.recurringTitleId);
      }
    }
    const rows: Prisma.VehicleExtraCostCreateManyInput[] = [];
    for (const [position, { next, before }] of pairs.entries()) {
      const { name, amount, period, financedAmount } = next;
      const recurringTitleId = await this.#saveBill(tx, target, vehicle.name, next, before);
      rows.push({
        ...{ tenantId, companyId, vehicleId: vehicle.id, position, name, amount, period },
        ...{ financedAmount: financedAmount ?? null, recurringTitleId },
      });
    }
    await tx.vehicleExtraCost.deleteMany({ where: { tenantId, vehicleId: vehicle.id } });
    await tx.vehicleExtraCost.createMany({ data: rows });
    return true;
  }

  /** O `id` da conta fixa desta conta, ou nulo se ela não é uma. */
  async #saveBill(
    tx: TenantTransaction,
    target: CompanyTarget,
    vehicleName: string,
    next: ExtraCostData,
    before: CurrentExtra | undefined,
  ): Promise<string | null> {
    const { name, amount, bill } = next;
    const existing = before?.bill ?? null;
    if (existing && isSameBill(next, before!)) return existing.recurringTitleId;
    if (existing) await this.recurring.endIn(tx, target, existing.recurringTitleId, Boolean(bill));
    if (!bill) return null;
    const { nextDueDate: startDate, installments } = bill;
    const id = randomUUID();
    await this.recurring.createIn(tx, target, {
      ...{ id, amount, startDate, installments, contactId: null, cardId: null },
      categoryId: installments
        ? await this.categories.findOrCreateExpense(tx, target, FINANCING_CATEGORY, PARENT_CATEGORY)
        : await this.categories.findOrCreateExpense(tx, target, PARENT_CATEGORY),
      description: `${name} · ${vehicleName}`.slice(0, MAX_DESCRIPTION),
    });
    return id;
  }
}

/** Liga cada conta enviada à que já existe: pela conta fixa ou, sem ela, pelo nome. */
function matchExtras(extras: ExtraCostData[], current: CurrentExtra[]) {
  const left = new Set(current);
  const take = (matches: (extra: CurrentExtra) => boolean) => {
    const found = [...left].find(matches);
    if (found) left.delete(found);
    return found;
  };
  const byBill = extras.map(({ bill }) =>
    bill?.recurringTitleId
      ? take((extra) => extra.bill?.recurringTitleId === bill.recurringTitleId)
      : undefined,
  );
  return extras.map((extra, index) => {
    const before = byBill[index] ?? take(({ name }) => name === extra.name);
    const { financedAmount = before?.financedAmount ?? null } = extra;
    const keepsBill = extra.bill === undefined && extra.period === 'MONTH';
    const bill = keepsBill ? (before?.bill ?? null) : extra.bill;
    return { next: { ...extra, bill, financedAmount }, before };
  });
}

const isSameBill = ({ name, amount, bill }: ExtraCostData, before: CurrentExtra): boolean =>
  name === before.name &&
  amount.equals(before.amount) &&
  bill?.nextDueDate === before.bill?.nextDueDate &&
  bill?.installments?.total === before.bill?.installments?.total &&
  bill?.installments?.paid === before.bill?.installments?.paid;

const isSameExtra = (next: ExtraCostData, before: CurrentExtra): boolean =>
  next.period === before.period &&
  String(next.financedAmount ?? null) === String(before.financedAmount) &&
  isSameBill(next, before);
