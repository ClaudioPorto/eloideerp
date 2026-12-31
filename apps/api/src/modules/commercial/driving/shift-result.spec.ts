import { describe, expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import {
  dailyGoals,
  type KilometerCost,
  rideResult,
  shiftResult,
  tripsFit,
} from './shift-result.ts';

const decimal = (value: string) => new Prisma.Decimal(value);
const COST = { perKm: decimal('0.70'), variable: decimal('0.50') };
const UNKNOWN = { perKm: null, variable: null };
const ride = (amount: string, kilometers: string, cost: KilometerCost = COST) => ({
  ...{ amount: decimal(amount), kilometers: decimal(kilometers), cost },
});
const RIDES = [ride('32', '12'), ride('18.50', '8')];

const text = (result: object) =>
  Object.fromEntries(
    Object.entries(result).map(([key, value]) => [key, value === null ? null : String(value)]),
  );

describe('resultado do turno', () => {
  it('fechado, cobra também os km sem passageiro', () => {
    expect(text(shiftResult(RIDES, 30, COST))).toEqual({
      ...{ revenue: '50.5', tripKilometers: '20', kilometers: '30', emptyKilometers: '10' },
      ...{ cost: '21', profit: '29.5', leftover: '35.5' },
    });
  });

  it('aberto, conta só as corridas', () => {
    expect(text(shiftResult(RIDES, null, COST))).toMatchObject({
      ...{ kilometers: '20', emptyKilometers: null, cost: '14', profit: '36.5' },
    });
  });

  it('sem o custo do veículo, não inventa lucro', () => {
    const nothing = { cost: null, profit: null, leftover: null };
    const unknown = ride('32', '12', UNKNOWN);
    expect(shiftResult(RIDES, 30, UNKNOWN)).toMatchObject(nothing);
    expect(shiftResult([...RIDES, unknown], 40, COST)).toMatchObject(nothing);
    expect(rideResult(unknown)).toEqual({ cost: null, profit: null });
  });

  it('cada corrida usa o custo do combustível dela', () => {
    const gasoline = { perKm: decimal('0.90'), variable: decimal('0.70') };
    // 12 × 0,70 + 8 × 0,90 + 10 × 0,70 e 12 × 0,50 + 8 × 0,70 + 10 × 0,50.
    const rides = [ride('32', '12'), ride('18.50', '8', gasoline)];
    expect(text(shiftResult(rides, 30, COST))).toMatchObject({
      ...{ cost: '22.6', profit: '27.9', leftover: '33.9' },
    });
  });

  it('o total arredonda uma vez só', () => {
    const small = { perKm: decimal('0.004'), variable: decimal('0.004') };
    const rides = [ride('1', '1', small), ride('1', '1', small)];
    expect(text(shiftResult(rides, 3, small))).toMatchObject({ cost: '0.01' });
  });

  it('um turno sem corridas dá prejuízo', () => {
    expect(text(shiftResult([], 10, COST))).toMatchObject({ revenue: '0', profit: '-7' });
  });

  it('a corrida arredonda o meio centavo para o par', () => {
    const half = { perKm: decimal('0.005'), variable: null };
    expect(text(rideResult(ride('10', '1', half)))).toEqual({ cost: '0', profit: '10' });
    expect(text(rideResult(ride('10', '3', half)))).toEqual({ cost: '0.02', profit: '9.98' });
  });

  it('as corridas cabem no painel, com um km de folga', () => {
    expect(tripsFit(RIDES, 19)).toBe(true);
    expect(tripsFit(RIDES, 18)).toBe(false);
  });
});

it('o mínimo do dia paga as contas, e a meta paga também a pessoa', () => {
  const goal = { monthlyIncome: decimal('4000'), monthlyBills: decimal('1000'), daysPerMonth: 24 };
  expect(text(dailyGoals(goal))).toEqual({ minimum: '41.67', target: '208.33' });
});
