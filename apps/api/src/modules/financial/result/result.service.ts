import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import {
  fromDbDate,
  monthsOf,
  type Period,
  periodRange,
  yearRange,
} from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { lineage } from '../categories/category-tree.ts';
import { RecurringTitlesService } from '../recurring/recurring-titles.service.ts';

const ZERO = new Prisma.Decimal(0);

/** O título conta pelo valor inteiro; as baixas dele e o que foi anulado ficam de fora. */
const COUNTED_ENTRY = { titleId: null, reversal: null } as const;
const COUNTED_TITLE = { cancellation: null } as const;

/** Receita de uma categoria em um mês (AAAA-MM). */
export interface MonthIncome {
  categoryId: string;
  month: string;
  amount: Prisma.Decimal;
}

@Injectable()
export class ResultService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(RecurringTitlesService) private readonly recurring: RecurringTitlesService,
  ) {}

  /**
   * Receitas menos despesas do mês (AAAA-MM), pela data de competência. O título conta pelo valor
   * inteiro, pago ou não; por isso, os lançamentos que são baixas dele ficam de fora. Os juros, a
   * multa e o desconto só existem quando o pagamento acontece, e contam no mês dele.
   */
  month(tenantId: string, companyId: string, month: string) {
    return this.period(tenantId, companyId, { from: month, to: month });
  }

  /** O mesmo, somado em todos os meses do período. */
  period(tenantId: string, companyId: string, period: Period) {
    const range = periodRange(period);
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      await this.recurring.createDue(tx, tenantId, companyId);
      const where = { tenantId, companyId, competenceDate: range };
      const entries = await tx.financialEntry.groupBy({
        by: ['categoryId'],
        where: { ...where, ...COUNTED_ENTRY },
        _sum: { amount: true },
      });
      const titles = await tx.financialTitle.groupBy({
        by: ['categoryId'],
        where: { ...where, ...COUNTED_TITLE },
        _sum: { amount: true },
      });
      const amounts = new Map<string, Prisma.Decimal>();
      for (const { categoryId, _sum } of [...entries, ...titles]) {
        amounts.set(categoryId, (amounts.get(categoryId) ?? ZERO).plus(_sum.amount ?? ZERO));
      }

      const adjustments = await adjustmentsIn(tx, tenantId, companyId, range);

      const categories = await tx.financialCategory.findMany({
        where: { tenantId, companyId },
        select: { id: true, name: true, kind: true, parentId: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      const byId = new Map(categories.map((category) => [category.id, category]));
      // Cada valor conta na categoria dele e em todas as que a reúnem.
      const totals = new Map<string, Prisma.Decimal>();
      for (const [categoryId, amount] of amounts) {
        for (const { id } of lineage(byId, categoryId)) {
          totals.set(id, (totals.get(id) ?? ZERO).plus(amount));
        }
      }
      const lines = categories.flatMap((category) => {
        const total = totals.get(category.id);
        return total ? [{ ...category, amount: amounts.get(category.id) ?? ZERO, total }] : [];
      });
      const total = (kind: 'INCOME' | 'EXPENSE') =>
        [...lines, ...adjustments]
          .filter((line) => line.kind === kind)
          .reduce((sum, { amount }) => sum.plus(amount), ZERO);
      const income = total('INCOME');
      const expense = total('EXPENSE');
      return {
        income: moneyToJson(income),
        expense: moneyToJson(expense),
        result: moneyToJson(income.minus(expense)),
        categories: lines.map((line) => ({
          ...line,
          amount: moneyToJson(line.amount),
          total: moneyToJson(line.total),
        })),
        adjustments: adjustments.map((item) => ({ ...item, amount: moneyToJson(item.amount) })),
      };
    });
  }

  /** Totais de cada mês do período, com o mesmo critério. */
  months(tenantId: string, companyId: string, period: Period) {
    const range = periodRange(period);
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      await this.recurring.createDue(tx, tenantId, companyId);
      const where = { tenantId, companyId, competenceDate: range };
      const entries = await tx.financialEntry.groupBy({
        by: ['kind', 'competenceDate'],
        where: { ...where, ...COUNTED_ENTRY },
        _sum: { amount: true },
      });
      const titles = await tx.financialTitle.groupBy({
        by: ['kind', 'competenceDate'],
        where: { ...where, ...COUNTED_TITLE },
        _sum: { amount: true },
      });
      const payments = await tx.financialEntry.groupBy({
        by: ['kind', 'paymentDate'],
        where: { tenantId, companyId, paymentDate: range, reversal: null },
        _sum: { lateFee: true, discount: true },
      });
      const months = new Map(
        monthsOf(period).map((month) => [month, { INCOME: ZERO, EXPENSE: ZERO }]),
      );
      const add = (date: Date, kind: 'INCOME' | 'EXPENSE', amount: Prisma.Decimal | null) => {
        const totals = months.get(fromDbDate(date).slice(0, 7))!;
        totals[kind] = totals[kind].plus(amount ?? ZERO);
      };
      for (const { kind, competenceDate, _sum } of [...entries, ...titles]) {
        add(competenceDate, kind, _sum.amount);
      }
      for (const { kind, paymentDate, _sum } of payments) {
        for (const item of toAdjustments({ kind, _sum })) add(paymentDate, item.kind, item.amount);
      }
      return [...months].map(([month, { INCOME, EXPENSE }]) => ({
        month,
        income: moneyToJson(INCOME),
        expense: moneyToJson(EXPENSE),
        result: moneyToJson(INCOME.minus(EXPENSE)),
      }));
    });
  }

  /**
   * Receitas do ano por categoria e mês, com o mesmo critério do resultado. A mesma categoria e o
   * mesmo mês podem aparecer mais de uma vez; quem usa soma.
   */
  async yearIncome(
    tx: TenantTransaction,
    tenantId: string,
    companyId: string,
    year: number,
  ): Promise<MonthIncome[]> {
    await this.recurring.createDue(tx, tenantId, companyId);
    const where = {
      tenantId,
      companyId,
      kind: 'INCOME',
      competenceDate: yearRange(year),
    } as const;
    const entries = await tx.financialEntry.groupBy({
      by: ['categoryId', 'competenceDate'],
      where: { ...where, ...COUNTED_ENTRY },
      _sum: { amount: true },
    });
    const titles = await tx.financialTitle.groupBy({
      by: ['categoryId', 'competenceDate'],
      where: { ...where, ...COUNTED_TITLE },
      _sum: { amount: true },
    });
    return [...entries, ...titles].map(({ categoryId, competenceDate, _sum }) => ({
      categoryId,
      month: fromDbDate(competenceDate).slice(0, 7),
      amount: _sum.amount ?? ZERO,
    }));
  }

  /** Juros e multas recebidos no ano, por categoria do título e mês do recebimento. */
  async yearLateFees(
    tx: TenantTransaction,
    tenantId: string,
    companyId: string,
    year: number,
  ): Promise<MonthIncome[]> {
    const fees = await tx.financialEntry.groupBy({
      by: ['categoryId', 'paymentDate'],
      where: {
        tenantId,
        companyId,
        kind: 'INCOME',
        paymentDate: yearRange(year),
        lateFee: { gt: 0 },
        reversal: null,
      },
      _sum: { lateFee: true },
    });
    return fees.map(({ categoryId, paymentDate, _sum }) => ({
      categoryId,
      month: fromDbDate(paymentDate).slice(0, 7),
      amount: _sum.lateFee ?? ZERO,
    }));
  }
}

/** Juros e descontos dos pagamentos do período. */
async function adjustmentsIn(
  tx: TenantTransaction,
  tenantId: string,
  companyId: string,
  range: { gte: Date; lt: Date },
) {
  const sums = await tx.financialEntry.groupBy({
    by: ['kind'],
    where: { tenantId, companyId, paymentDate: range, reversal: null },
    _sum: { lateFee: true, discount: true },
    orderBy: { kind: 'asc' },
  });
  return sums.flatMap(toAdjustments);
}

interface PaymentSum {
  kind: 'INCOME' | 'EXPENSE';
  _sum: { lateFee: Prisma.Decimal | null; discount: Prisma.Decimal | null };
}

/** O desconto tem o efeito contrário ao do título. */
const toAdjustments = ({ kind, _sum }: PaymentSum) =>
  [
    { type: 'LATE_FEE' as const, kind, amount: _sum.lateFee ?? ZERO },
    {
      type: 'DISCOUNT' as const,
      kind: kind === 'INCOME' ? ('EXPENSE' as const) : ('INCOME' as const),
      amount: _sum.discount ?? ZERO,
    },
  ].filter(({ amount }) => !amount.isZero());
