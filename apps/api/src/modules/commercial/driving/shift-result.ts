import { Prisma } from '../../../generated/prisma/client.ts';
import { roundMoney } from '../../../shared/money/money.ts';

type Decimal = Prisma.Decimal;

export interface Ride {
  amount: Decimal;
  kilometers: Decimal;
}

export interface KilometerCost {
  /** Tudo: combustível, desgaste e o que se paga rodando ou não. */
  perKm: Decimal | null;
  /** Só combustível e desgaste. */
  variable: Decimal | null;
}

/** O painel não mostra os metros: a soma das corridas pode passar dele em até um km. */
const ROUNDING_KM = 1;

export const tripsFit = (rides: Ride[], odometerKm: number): boolean =>
  sum(rides.map(({ kilometers }) => kilometers)).lte(odometerKm + ROUNDING_KM);

const times = (kilometers: Decimal, cost: Decimal | null) =>
  cost && roundMoney(kilometers.times(cost));

export function rideResult({ amount, kilometers }: Ride, { perKm }: KilometerCost) {
  const cost = times(kilometers, perKm);
  return { cost, profit: cost && amount.minus(cost) };
}

/**
 * O custo do turno conta todos os km do painel, também os rodados sem passageiro. Enquanto ele está
 * aberto, `odometerKm` é nulo e só se conhecem os km das corridas.
 *
 * `leftover` é o que sobra depois do combustível e do desgaste, para pagar as contas do mês e a
 * pessoa. É ele que se compara com a meta: as contas já fazem parte dela.
 */
export function shiftResult(rides: Ride[], odometerKm: number | null, cost: KilometerCost) {
  const revenue = sum(rides.map(({ amount }) => amount));
  const tripKilometers = sum(rides.map(({ kilometers }) => kilometers));
  const kilometers =
    odometerKm === null ? tripKilometers : Prisma.Decimal.max(odometerKm, tripKilometers);
  const total = times(kilometers, cost.perKm);
  const variable = times(kilometers, cost.variable);
  return {
    revenue,
    tripKilometers,
    kilometers,
    emptyKilometers: odometerKm === null ? null : kilometers.minus(tripKilometers),
    cost: total,
    profit: total && revenue.minus(total),
    leftover: variable && revenue.minus(variable),
  };
}

/**
 * Quanto precisa sobrar em cada dia de trabalho: o mínimo paga as contas do mês, e a meta paga também
 * a pessoa.
 */
export const dailyGoals = (goal: {
  monthlyIncome: Decimal;
  monthlyBills: Decimal;
  daysPerMonth: number;
}) => ({
  minimum: roundMoney(goal.monthlyBills.div(goal.daysPerMonth)),
  target: roundMoney(goal.monthlyBills.plus(goal.monthlyIncome).div(goal.daysPerMonth)),
});

const sum = (values: Decimal[]) =>
  values.reduce((total, value) => total.plus(value), new Prisma.Decimal(0));
