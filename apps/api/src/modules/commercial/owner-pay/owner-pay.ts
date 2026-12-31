import type { Prisma } from '../../../generated/prisma/client.ts';
import type { TenantTransaction } from '../../../shared/database/database.service.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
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
