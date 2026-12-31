import { describe, expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import { type CompanyPace, kilometerGoals, type KilometerVehicle, priceFor } from './profit.ts';

const decimal = (value: string | number) => new Prisma.Decimal(value);

describe('lucro desejado', () => {
  it('é uma parte do custo, e não do preço', () => {
    expect(priceFor(decimal('1'), decimal('30')).toString()).toBe('1.3');
    expect(priceFor(decimal('0.9'), decimal('0')).toString()).toBe('0.9');
  });
});

const car: KilometerVehicle = {
  ...{ id: 'gol', name: 'Gol', isMain: true },
  ...{ costPerKm: decimal('0.8'), yearlyKm: decimal(24_000) },
  depreciationPerKm: decimal('0.1'),
};
const pace: CompanyPace = {
  ...{ monthlyCosts: decimal(400), percent: decimal(50) },
  ...{ daysPerMonth: 20, hoursPerDay: decimal(8) },
};

/** Em texto, para comparar sem depender do objeto decimal. */
const goalsOf = (vehicles: KilometerVehicle[], change: Partial<CompanyPace> = {}) =>
  kilometerGoals(vehicles, { ...pace, ...change }).map((goal) =>
    Object.fromEntries(
      Object.entries(goal).map(([key, value]) => [
        key,
        Prisma.Decimal.isDecimal(value) ? value.toFixed() : value,
      ]),
    ),
  );

describe('objetivo por km', () => {
  it('soma as contas da empresa ao custo do veículo e aplica o lucro', () => {
    // R$ 400,00 por mês em 2.000 km são R$ 0,20 por km. 100 km por dia, em 8 horas.
    expect(goalsOf([car])).toEqual([
      {
        ...{ id: 'gol', name: 'Gol', isMain: true },
        ...{ vehicleCostPerKm: '0.8', companyCostPerKm: '0.2', costPerKm: '1' },
        billsPerKm: '0.9',
        ...{ profitPerKm: '0.5', pricePerKm: '1.5' },
        ...{ kilometersPerDay: '100', costPerDay: '100' },
        ...{ perDay: '150', perHour: '18.75', perMinute: '0.3125' },
      },
    ]);
  });

  it('divide as contas da empresa pelos km de todos os veículos', () => {
    const van = { ...car, id: 'kombi', isMain: false, yearlyKm: decimal(72_000) };
    const goals = goalsOf([car, van]);
    expect(goals.map(({ companyCostPerKm }) => companyCostPerKm)).toEqual(['0.05', '0.05']);
  });

  it('sem os km ou o combustível, não inventa o objetivo', () => {
    const [noKm] = goalsOf([{ ...car, yearlyKm: null }]);
    expect(noKm).toMatchObject({ vehicleCostPerKm: '0.8', costPerKm: null, pricePerKm: null });
    const [noFuel] = goalsOf([{ ...car, costPerKm: null }]);
    expect(noFuel).toMatchObject({ companyCostPerKm: '0.2', costPerKm: null, perDay: null });
  });

  it('mostra até onde dá com o que foi informado', () => {
    expect(goalsOf([car], { percent: null })[0]).toMatchObject({
      ...{ costPerKm: '1', pricePerKm: null, costPerDay: '100', perDay: null },
    });
    expect(goalsOf([car], { daysPerMonth: null })[0]).toMatchObject({
      ...{ pricePerKm: '1.5', kilometersPerDay: null, perDay: null, perHour: null },
    });
    expect(goalsOf([car], { hoursPerDay: null })[0]).toMatchObject({
      ...{ perDay: '150', perHour: null, perMinute: null },
    });
  });

  it('com lucro zero, o objetivo é o custo', () => {
    expect(goalsOf([car], { percent: decimal(0) })[0]).toMatchObject({
      ...{ pricePerKm: '1', profitPerKm: '0', perDay: '100' },
    });
  });
});
