import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import { DatabaseService } from '../../../shared/database/database.service.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { monthRange } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';

const ZERO = new Prisma.Decimal(0);

@Injectable()
export class ResultService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
  ) {}

  /**
   * Receitas menos despesas do mês (AAAA-MM), pela data de competência. O título conta pelo valor
   * inteiro, pago ou não; por isso, os lançamentos que são baixas dele ficam de fora.
   */
  month(tenantId: string, companyId: string, month: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const where = { tenantId, companyId, competenceDate: monthRange(month) };
      const entries = await tx.financialEntry.groupBy({
        by: ['categoryId'],
        where: { ...where, titleId: null, reversal: null },
        _sum: { amount: true },
      });
      const titles = await tx.financialTitle.groupBy({
        by: ['categoryId'],
        where: { ...where, cancellation: null },
        _sum: { amount: true },
      });
      const amounts = new Map<string, Prisma.Decimal>();
      for (const { categoryId, _sum } of [...entries, ...titles]) {
        amounts.set(categoryId, (amounts.get(categoryId) ?? ZERO).plus(_sum.amount ?? ZERO));
      }

      const categories = await tx.financialCategory.findMany({
        where: { tenantId, companyId, id: { in: [...amounts.keys()] } },
        select: { id: true, name: true, kind: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      const lines = categories.map((category) => ({
        ...category,
        amount: amounts.get(category.id) ?? ZERO,
      }));
      const total = (kind: 'INCOME' | 'EXPENSE') =>
        lines
          .filter((line) => line.kind === kind)
          .reduce((sum, { amount }) => sum.plus(amount), ZERO);
      const income = total('INCOME');
      const expense = total('EXPENSE');
      return {
        income: moneyToJson(income),
        expense: moneyToJson(expense),
        result: moneyToJson(income.minus(expense)),
        categories: lines.map((line) => ({ ...line, amount: moneyToJson(line.amount) })),
      };
    });
  }
}
