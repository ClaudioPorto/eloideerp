import { Prisma } from '../../../generated/prisma/client.ts';
import type { TenantTransaction } from '../../../shared/database/database.service.ts';
import { moneyToJson, roundMoney } from '../../../shared/money/money.ts';
import { fromDbDate, monthRange } from '../../../shared/time/civil-date.ts';
import { currentProfile } from '../../enterprise/index.ts';
import { reservesFor } from '../hourly-rate/hourly-rate.ts';
import { currentDas } from '../hourly-rate/rules.ts';

type Decimal = Prisma.Decimal;

/** Quantos dias por mês, enquanto a empresa não informa os dela. */
export const USUAL_DAYS = 22;

/**
 * Quanto separar por mês, além do salário do dono: o 13º, as férias com um terço e o DAS. É a mesma
 * conta do valor da hora de um terceiro, porque o dono do MEI também não é empregado.
 */
export interface SalaryCharges {
  thirteenth: Decimal;
  vacation: Decimal;
  /** Nulo se a empresa não é MEI: aí, o imposto depende do faturamento. */
  das: Decimal | null;
  total: Decimal;
}

export async function salaryChargesOf(
  tx: TenantTransaction,
  salary: Decimal,
  { isMei }: { isMei: boolean },
): Promise<SalaryCharges> {
  const { thirteenth, vacation } = reservesFor(salary);
  const das = isMei ? await currentDas(tx) : null;
  const reserves = thirteenth.plus(vacation);
  return { thirteenth, vacation, das, total: das ? reserves.plus(das) : reserves };
}

export interface OwnerPay {
  salary: Decimal;
  daysPerMonth: number;
  charges: SalaryCharges;
}

/** O DAS de hoje, que a empresa paga com ou sem salário informado. Nulo se ela não é MEI. */
export async function companyDasOf(
  tx: TenantTransaction,
  { tenantId, companyId }: { tenantId: string; companyId: string },
): Promise<Decimal | null> {
  const isMei = (await currentProfile(tx, tenantId, companyId))?.framework === 'MEI';
  return isMei ? currentDas(tx) : null;
}

/** O salário do dono e os dias de trabalho, que são da empresa toda. `null` se não informou. */
export async function ownerPayOf(
  tx: TenantTransaction,
  { tenantId, companyId }: { tenantId: string; companyId: string },
): Promise<OwnerPay | null> {
  const goal = await tx.driverGoal.findUnique({
    where: { tenantId_companyId: { tenantId, companyId } },
  });
  if (!goal) return null;
  const { monthlyIncome: salary, daysPerMonth } = goal;
  const isMei = (await currentProfile(tx, tenantId, companyId))?.framework === 'MEI';
  return { salary, daysPerMonth, charges: await salaryChargesOf(tx, salary, { isMei }) };
}

/** Quem já cadastrou o DAS como conta fixa não o paga duas vezes. */
export const hasDasIn = (bills: { description: string }[]) =>
  bills.some(({ description }) => /\bDAS\b/i.test(description));

/**
 * O próximo dia do pagamento, de hoje em diante, sem voltar a um mês anterior a `month` (AAAA-MM).
 * `day` vai até 28 e existe em todos os meses.
 */
export function nextPayDate(month: string, day: number, today: string): string {
  const dayOf = (of: string) => `${of}-${String(day).padStart(2, '0')}`;
  const thisMonth = today.slice(0, 7);
  const date = dayOf(month > thisMonth ? month : thisMonth);
  return date < today ? dayOf(monthAfter(date)) : date;
}

/** O mês (AAAA-MM) seguinte ao de uma data. */
export const monthAfter = (date: string): string =>
  fromDbDate(monthRange(date.slice(0, 7)).lt).slice(0, 7);

export type ReserveKind = 'THIRTEENTH' | 'VACATION' | 'DAS';

/**
 * Quanto guardar neste mês de cada encargo. O 13º e as férias param quando já há um inteiro guardado;
 * o DAS vence todo mês e se acumula se não for pago.
 */
export function reservesToAdd(
  salary: Decimal,
  das: Decimal | null,
  saved: Partial<Record<ReserveKind, Decimal>>,
): [ReserveKind, Decimal][] {
  const { thirteenth, vacation } = reservesFor(salary);
  const upTo = (goal: Decimal, amount: Decimal, kind: ReserveKind) =>
    Prisma.Decimal.min(amount, goal.minus(saved[kind] ?? 0));
  const all: [ReserveKind, Decimal | null][] = [
    ['THIRTEENTH', upTo(salary, thirteenth, 'THIRTEENTH')],
    ['VACATION', upTo(roundMoney(salary.times(4).dividedBy(3)), vacation, 'VACATION')],
    ['DAS', das],
  ];
  return all.flatMap(([kind, amount]) => (amount?.gt(0) ? [[kind, amount]] : []));
}

export const chargesToView = ({ thirteenth, vacation, das, total }: SalaryCharges) => ({
  thirteenth: moneyToJson(thirteenth),
  vacation: moneyToJson(vacation),
  das: das && moneyToJson(das),
  total: moneyToJson(total),
});

export const ownerPayToView = ({ salary, charges }: OwnerPay) => ({
  salary: moneyToJson(salary),
  ...chargesToView(charges),
});
