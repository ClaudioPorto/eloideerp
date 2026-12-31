import type { Prisma } from '../../../generated/prisma/client.ts';
import type { TenantTransaction } from '../../../shared/database/database.service.ts';
import { toDbDate, todayInBrazil } from '../../../shared/time/civil-date.ts';
import { monthlyDas } from './hourly-rate.ts';

/** O que vale em `today`. */
export async function rulesOf(tx: TenantTransaction, today: string) {
  const started = startedBy(today);
  const { rule, minimumWage } = await dasRulesOf(tx, today);
  const { fromDate } = await tx.incomeTaxBracket.findFirstOrThrow(started);
  const brackets = await tx.incomeTaxBracket.findMany({
    where: { fromDate },
    orderBy: { above: 'asc' },
  });
  const { annualAmount } = await tx.meiRevenueLimit.findFirstOrThrow({
    where: { fromYear: { lte: Number(today.slice(0, 4)) } },
    orderBy: { fromYear: 'desc' },
  });
  return { rule, rates: { ...rule, minimumWage, brackets }, limit: annualAmount };
}

/** O DAS de um MEI que presta serviços, de hoje ou do dia informado. */
export async function currentDas(
  tx: TenantTransaction,
  date = todayInBrazil(),
): Promise<Prisma.Decimal> {
  const { rule, minimumWage } = await dasRulesOf(tx, date);
  return monthlyDas({ ...rule, minimumWage });
}

const startedBy = (today: string) =>
  ({
    where: { fromDate: { lte: toDbDate(today) } },
    orderBy: { fromDate: 'desc' },
  }) as const satisfies Prisma.SelfEmployedRuleFindFirstArgs;

async function dasRulesOf(tx: TenantTransaction, today: string) {
  const rule = await tx.selfEmployedRule.findFirstOrThrow(startedBy(today));
  const { minimumWage } = await tx.payrollRule.findFirstOrThrow(startedBy(today));
  return { rule, minimumWage };
}
