import { formatReais, toAmount, toCents } from './money';
import type { DriverGoal, OwnerPay, SalaryCharges } from './session';

/** O salário do dono e os dias de trabalho, que valem para a empresa toda. */
export interface PayData {
  monthlyIncome: string;
  daysPerMonth: number;
  /** Só no MEI: o dono também é um colaborador, com um dia para receber. */
  payDay?: number;
  owner?: { name: string; document: string; phone: string; specialty: string };
}

/** Quantos dias por mês, enquanto a empresa não informa os dela. A API usa o mesmo número. */
export const USUAL_DAYS = 22;

export const yearlyKmOf = (dailyKm: number, daysPerMonth: number | null | undefined): number =>
  dailyKm * (daysPerMonth ?? USUAL_DAYS) * 12;

/** Cada encargo com o seu valor. O que não se aplica fica de fora. */
export const chargeLines = (charges: SalaryCharges): [label: string, amount: string][] => [
  ['13º salário, por mês', charges.thirteenth],
  ['Férias e um terço, por mês', charges.vacation],
  ...(charges.das === null ? [] : [['DAS do MEI', charges.das] as [string, string]]),
];

/** O salário do dono e os encargos, como a meta os conhece. `null` se não informou. */
export const ownerPayOf = (
  goal: Pick<DriverGoal, 'monthlyIncome' | 'charges'> | null | undefined,
): OwnerPay | null =>
  goal?.monthlyIncome && goal.charges ? { salary: goal.monthlyIncome, ...goal.charges } : null;

/** De onde vem cada real da meta, na ordem da conta. */
export function goalLines(goal: DriverGoal): [label: string, value: string][] {
  const { monthlyIncome, recurringBills, vehicleBills, charges } = goal;
  const vehicles = new Set(vehicleBills.map(({ vehicle }) => vehicle));
  const lines: [string, string][] = [
    ['Contas fixas', recurringBills],
    ...vehicleBills.map(({ vehicle, name, amount }): [string, string] => [
      vehicles.size > 1 ? `${name} (${vehicle}), por mês` : `${name} do veículo, por mês`,
      amount,
    ]),
    ...(monthlyIncome === null ? [] : [['Seu salário', monthlyIncome] as [string, string]]),
    ...(charges
      ? chargeLines(charges).filter(([label]) => !charges.isDasInBills || !label.startsWith('DAS'))
      : []),
  ];
  return lines.map(([label, amount]) => [label, formatReais(amount)]);
}

/** Divide centavos, com a metade para o centavo par, como a API. */
export function divideCents(cents: bigint, by: bigint): bigint {
  const [quotient, rest] = [cents / by, (cents % by) * 2n];
  return rest > by || (rest === by && quotient % 2n === 1n) ? quotient + 1n : quotient;
}

/** Por mês, o que se paga uma vez por ano. */
export const monthOf = (yearly: string): string => toAmount(divideCents(toCents(yearly), 12n));
