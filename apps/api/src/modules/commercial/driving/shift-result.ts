import { Prisma } from '../../../generated/prisma/client.ts';
import { roundMoney } from '../../../shared/money/money.ts';

type Decimal = Prisma.Decimal;

export interface Ride {
  amount: Decimal;
  kilometers: Decimal;
}

export interface CostedRide extends Ride {
  /** O do combustível usado nela. */
  cost: KilometerCost;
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

export const revenueOf = (rides: Ride[]) => sum(rides.map(({ amount }) => amount));

export function rideResult({ amount, kilometers, cost: { perKm } }: CostedRide) {
  const cost = perKm && roundMoney(kilometers.times(perKm));
  return { cost, profit: cost && amount.minus(cost) };
}

/**
 * O custo do turno conta todos os km do painel, também os rodados sem passageiro. Enquanto ele está
 * aberto, `odometerKm` é nulo e só se conhecem os km das corridas. Cada corrida usa o custo dela;
 * `emptyCost` é o dos km sem passageiro. O arredondamento é um só, no total.
 *
 * `leftover` é o que sobra depois do combustível e do desgaste, para pagar as contas do mês e a
 * pessoa. É ele que se compara com a meta: as contas já fazem parte dela.
 */
export function shiftResult(
  rides: CostedRide[],
  odometerKm: number | null,
  emptyCost: KilometerCost,
) {
  const revenue = revenueOf(rides);
  const tripKilometers = sum(rides.map(({ kilometers }) => kilometers));
  const kilometers =
    odometerKm === null ? tripKilometers : Prisma.Decimal.max(odometerKm, tripKilometers);
  const empty = { kilometers: kilometers.minus(tripKilometers), cost: emptyCost };
  const costOf = (kind: keyof KilometerCost) => {
    const parts = [...rides, empty].map(({ kilometers: km, cost }) => cost[kind]?.times(km));
    const known = parts.filter((part) => part !== undefined);
    return known.length === parts.length ? roundMoney(sum(known)) : null;
  };
  const total = costOf('perKm');
  const variable = costOf('variable');
  return {
    revenue,
    tripKilometers,
    kilometers,
    emptyKilometers: odometerKm === null ? null : empty.kilometers,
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
