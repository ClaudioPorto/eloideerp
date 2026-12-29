import { describe, expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import { dailyGoals, rideResult, shiftResult, tripsFit } from './shift-result.ts';

const decimal = (value: string) => new Prisma.Decimal(value);
const ride = (amount: string, kilometers: string) => ({
  amount: decimal(amount),
  kilometers: decimal(kilometers),
});
const COST = { perKm: decimal('0.70'), variable: decimal('0.50') };
const UNKNOWN = { perKm: null, variable: null };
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
    expect(shiftResult(RIDES, 30, UNKNOWN)).toMatchObject({
      ...{ cost: null, profit: null, leftover: null },
    });
    expect(rideResult(RIDES[0]!, UNKNOWN)).toEqual({ cost: null, profit: null });
  });

  it('um turno sem corridas dá prejuízo', () => {
    expect(text(shiftResult([], 10, COST))).toMatchObject({ revenue: '0', profit: '-7' });
  });

  it('a corrida arredonda o meio centavo para o par', () => {
    const half = { perKm: decimal('0.005'), variable: null };
    expect(text(rideResult(ride('10', '1'), half))).toEqual({ cost: '0', profit: '10' });
    expect(text(rideResult(ride('10', '3'), half))).toEqual({ cost: '0.02', profit: '9.98' });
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
