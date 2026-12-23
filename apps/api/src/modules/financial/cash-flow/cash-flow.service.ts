import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import { DatabaseService } from '../../../shared/database/database.service.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate, monthRange } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';

interface Balance {
  opening: Prisma.Decimal;
  income: Prisma.Decimal;
  expense: Prisma.Decimal;
}

const ZERO = new Prisma.Decimal(0);

@Injectable()
export class CashFlowService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
  ) {}

  /**
   * Saldos do mês (AAAA-MM), por conta e no total. Só entram lançamentos não estornados, na data
   * do pagamento; títulos em aberto ficam de fora. As contas arquivadas aparecem, porque o
   * dinheiro que passou por elas faz parte dos saldos.
   */
  month(tenantId: string, companyId: string, month: string) {
    const range = monthRange(month);
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const accounts = await tx.financialAccount.findMany({
        where: { tenantId, companyId, openingDate: { lt: range.lt } },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      const sums = async (paymentDate: Prisma.DateTimeFilter) => {
        const groups = await tx.financialEntry.groupBy({
          by: ['accountId', 'kind'],
          where: { tenantId, companyId, paymentDate, reversal: null },
          _sum: { amount: true },
        });
        return (accountId: string, kind: 'INCOME' | 'EXPENSE') =>
          groups.find((group) => group.accountId === accountId && group.kind === kind)?._sum
            .amount ?? ZERO;
      };
      const before = await sums({ lt: range.gte });
      const during = await sums(range);

      const balances = accounts.map((account) => ({
        account,
        balance: {
          // Não há lançamento anterior ao saldo inicial da conta. Se ela começou neste mês, o
          // saldo de partida é o próprio saldo inicial.
          opening: account.openingBalance
            .plus(before(account.id, 'INCOME'))
            .minus(before(account.id, 'EXPENSE')),
          income: during(account.id, 'INCOME'),
          expense: during(account.id, 'EXPENSE'),
        },
      }));
      const total = balances.reduce<Balance>(
        (sum, { balance }) => ({
          opening: sum.opening.plus(balance.opening),
          income: sum.income.plus(balance.income),
          expense: sum.expense.plus(balance.expense),
        }),
        { opening: ZERO, income: ZERO, expense: ZERO },
      );
      return {
        total: toView(total),
        accounts: balances.map(({ account, balance }) => ({
          id: account.id,
          name: account.name,
          openingDate: fromDbDate(account.openingDate),
          ...toView(balance),
        })),
      };
    });
  }
}

const toView = ({ opening, income, expense }: Balance) => ({
  opening: moneyToJson(opening),
  income: moneyToJson(income),
  expense: moneyToJson(expense),
  closing: moneyToJson(opening.plus(income).minus(expense)),
});
