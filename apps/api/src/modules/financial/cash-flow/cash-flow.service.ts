import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import type { FinancialAccountModel } from '../../../generated/prisma/models.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import {
  fromDbDate,
  monthRange,
  monthsOf,
  type Period,
  periodRange,
  toDbDate,
} from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';

/** O que mudou o saldo de uma conta em um período. */
interface Movement {
  income: Prisma.Decimal;
  expense: Prisma.Decimal;
  transferredIn: Prisma.Decimal;
  transferredOut: Prisma.Decimal;
}

const ZERO = new Prisma.Decimal(0);

@Injectable()
export class CashFlowService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
  ) {}

  /**
   * Saldos do mês (AAAA-MM), por conta e no total. Só entram lançamentos e transferências não
   * estornados, na data em que o dinheiro se moveu; títulos em aberto ficam de fora. As contas
   * arquivadas aparecem, porque o dinheiro que passou por elas faz parte dos saldos. No total, as
   * transferências se anulam e por isso não aparecem.
   */
  month(tenantId: string, companyId: string, month: string) {
    const range = monthRange(month);
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const accounts = await tx.financialAccount.findMany({
        where: { tenantId, companyId, openingDate: { lt: range.lt } },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      const before = await movements(tx, { tenantId, companyId }, { lt: range.gte });
      const during = await movements(tx, { tenantId, companyId }, range);

      const balances = accounts.map((account) => {
        const movement = during(account.id);
        // Não há movimento anterior ao saldo inicial da conta. Se ela começou neste mês, o saldo de
        // partida é o próprio saldo inicial.
        const opening = account.openingBalance.plus(net(before(account.id)));
        return { account, movement, opening, closing: opening.plus(net(movement)) };
      });
      const total = (value: (balance: (typeof balances)[number]) => Prisma.Decimal) =>
        moneyToJson(balances.reduce((sum, balance) => sum.plus(value(balance)), ZERO));
      return {
        total: {
          opening: total(({ opening }) => opening),
          income: total(({ movement }) => movement.income),
          expense: total(({ movement }) => movement.expense),
          closing: total(({ closing }) => closing),
        },
        accounts: balances.map(({ account, movement, opening, closing }) => ({
          id: account.id,
          name: account.name,
          openingDate: fromDbDate(account.openingDate),
          opening: moneyToJson(opening),
          income: moneyToJson(movement.income),
          expense: moneyToJson(movement.expense),
          transferredIn: moneyToJson(movement.transferredIn),
          transferredOut: moneyToJson(movement.transferredOut),
          closing: moneyToJson(closing),
        })),
      };
    });
  }

  /** Saldo de uma conta no fim do dia. Antes do saldo inicial dela, é o próprio saldo inicial. */
  async balanceIn(tx: TenantTransaction, account: FinancialAccountModel, date: string) {
    const { tenantId, companyId, id, openingBalance } = account;
    const until = await movements(tx, { tenantId, companyId }, { lte: toDbDate(date) });
    return openingBalance.plus(net(until(id)));
  }

  /**
   * O total de `month` em cada mês do período. O saldo inicial de uma conta aberta em um mês já faz
   * parte do saldo de partida dele, como em `month`.
   */
  months(tenantId: string, companyId: string, period: Period) {
    const range = periodRange(period);
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const accounts = await tx.financialAccount.findMany({
        where: { tenantId, companyId, openingDate: { lt: range.lt } },
        select: { openingBalance: true, openingDate: true },
      });
      const sums = await tx.financialEntry.groupBy({
        by: ['kind', 'paymentDate'],
        where: { tenantId, companyId, paymentDate: { lt: range.lt }, reversal: null },
        _sum: { amount: true },
      });
      const entries = sums.map(({ kind, paymentDate, _sum }) => ({
        kind,
        month: fromDbDate(paymentDate).slice(0, 7),
        amount: _sum.amount ?? ZERO,
      }));
      const total = (kind: 'INCOME' | 'EXPENSE', isIn: (month: string) => boolean) =>
        entries
          .filter((entry) => entry.kind === kind && isIn(entry.month))
          .reduce((sum, { amount }) => sum.plus(amount), ZERO);
      return monthsOf(period).map((month) => {
        const opening = accounts
          .filter(({ openingDate }) => fromDbDate(openingDate).slice(0, 7) <= month)
          .reduce((sum, { openingBalance }) => sum.plus(openingBalance), ZERO)
          .plus(total('INCOME', (other) => other < month))
          .minus(total('EXPENSE', (other) => other < month));
        const income = total('INCOME', (other) => other === month);
        const expense = total('EXPENSE', (other) => other === month);
        return {
          month,
          opening: moneyToJson(opening),
          income: moneyToJson(income),
          expense: moneyToJson(expense),
          closing: moneyToJson(opening.plus(income).minus(expense)),
        };
      });
    });
  }
}

const net = ({ income, expense, transferredIn, transferredOut }: Movement) =>
  income.minus(expense).plus(transferredIn).minus(transferredOut);

/** Soma os movimentos do período e devolve uma consulta por conta. */
async function movements(
  tx: TenantTransaction,
  company: { tenantId: string; companyId: string },
  period: Prisma.DateTimeFilter,
): Promise<(accountId: string) => Movement> {
  const entries = await tx.financialEntry.groupBy({
    by: ['accountId', 'kind'],
    where: { ...company, paymentDate: period, reversal: null },
    _sum: { amount: true },
  });
  const transfers = await tx.financialTransfer.groupBy({
    by: ['fromAccountId', 'toAccountId'],
    where: { ...company, transferDate: period, reversal: null },
    _sum: { amount: true },
  });
  const sum = (groups: { _sum: { amount: Prisma.Decimal | null } }[]) =>
    groups.reduce((total, { _sum }) => total.plus(_sum.amount ?? ZERO), ZERO);
  return (id) => {
    const ofKind = (kind: 'INCOME' | 'EXPENSE') =>
      sum(entries.filter((group) => group.accountId === id && group.kind === kind));
    return {
      income: ofKind('INCOME'),
      expense: ofKind('EXPENSE'),
      transferredIn: sum(transfers.filter(({ toAccountId }) => toAccountId === id)),
      transferredOut: sum(transfers.filter(({ fromAccountId }) => fromAccountId === id)),
    };
  };
}
