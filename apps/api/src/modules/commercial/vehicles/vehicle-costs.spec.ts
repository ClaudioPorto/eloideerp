import { describe, expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import type { VehicleFuel } from '../../../generated/prisma/enums.ts';
import {
  fixedCostOf,
  fuelUseOf,
  measuredYearlyKm,
  mileageOf,
  partCostPerKm,
  savingsOf,
  variableCostOf,
  wearOf,
} from './vehicle-costs.ts';

const decimal = (value: string | number) => new Prisma.Decimal(value);
const refuel = (
  odometer: number,
  liters: string,
  amount: string,
  fuel: VehicleFuel = 'GASOLINE',
) => ({
  date: '2026-12-01',
  fuel,
  odometer,
  liters: decimal(liters),
  amount: decimal(amount),
});
const gasoline = { fuel: 'GASOLINE' as const, productCost: null };
const nothing = { ...gasoline, consumption: null, fuelPrice: null };
const text = (use: ReturnType<typeof fuelUseOf>) => ({
  consumption: use.consumption?.toFixed(),
  price: use.price?.toFixed(),
  costPerKm: use.costPerKm?.toFixed(),
  isMeasured: use.isMeasured,
});

describe('custo dos itens de desgaste', () => {
  it('é a parte gasta em cada km', () => {
    const oil = { quantity: decimal(1), unitCost: decimal(400), lifespanKm: 10_000 };
    const tires = { quantity: decimal(4), unitCost: decimal(400), lifespanKm: 50_000 };
    expect(partCostPerKm(oil).toFixed()).toBe('0.04');
    expect(partCostPerKm({ ...tires, quantity: decimal(1) }).toFixed()).toBe('0.008');
    expect(partCostPerKm(tires).toFixed()).toBe('0.032');
    const fuel = fuelUseOf([], { ...gasoline, consumption: decimal(10), fuelPrice: decimal(6) });
    const parts = [oil, tires].map(partCostPerKm);
    expect(variableCostOf(fuel, parts)?.toFixed()).toBe('0.672');
    expect(variableCostOf(fuelUseOf([], nothing), parts)).toBeNull();
  });
});

describe('consumo', () => {
  const informed = { ...gasoline, consumption: decimal(12), fuelPrice: decimal(6) };

  it('usa o informado, com o preço do último abastecimento', () => {
    expect(text(fuelUseOf([], informed))).toEqual({
      ...{ consumption: '12', price: '6', costPerKm: '0.5' },
      isMeasured: false,
    });
    expect(text(fuelUseOf([refuel(1000, '40', '288')], informed))).toMatchObject({
      ...{ consumption: '12', price: '7.2', costPerKm: '0.6' },
      isMeasured: false,
    });
  });

  it('a partir do terceiro abastecimento, é o medido', () => {
    // O primeiro só marca a partida: 80 litros para 800 km. O preço é o do último.
    const refuels = [
      refuel(1800, '45', '288'),
      refuel(1000, '10', '99'),
      refuel(1400, '35', '210'),
    ];
    expect(text(fuelUseOf(refuels, informed))).toEqual({
      ...{ consumption: '10', price: '6.4', costPerKm: '0.64' },
      isMeasured: true,
    });
  });

  it('com dois combustíveis, só conta os km entre dois abastecimentos seguidos do mesmo', () => {
    // De 1.300 a 1.500 e de 1.500 a 1.600 rodou com os dois: esses km não contam para nenhum.
    const refuels = [
      refuel(1000, '40', '240'),
      refuel(1200, '20', '120'),
      refuel(1300, '10', '65'),
      refuel(1500, '30', '120', 'ETHANOL'),
      refuel(1600, '15', '105'),
    ];
    expect(text(fuelUseOf(refuels, informed))).toEqual({
      ...{ consumption: '10', price: '7', costPerKm: '0.7' },
      isMeasured: true,
    });
    const ethanol = { ...informed, fuel: 'ETHANOL' as const, consumption: decimal(8) };
    expect(text(fuelUseOf(refuels, ethanol))).toEqual({
      ...{ consumption: '8', price: '4', costPerKm: '0.5' },
      isMeasured: false,
    });
  });

  it('o preço do cadastro vale antes do último pago', () => {
    const refuels = [refuel(1000, '40', '288')];
    const linked = { ...informed, productCost: decimal('6.6') };
    expect(fuelUseOf(refuels, linked)).toMatchObject({ priceSource: 'PRODUCT' });
    expect(text(fuelUseOf(refuels, linked)).costPerKm).toBe('0.55');
    expect(fuelUseOf(refuels, informed).priceSource).toBe('REFUEL');
    expect(fuelUseOf([], informed).priceSource).toBe('INFORMED');
    expect(fuelUseOf([], nothing).priceSource).toBeNull();
  });

  it('compara cada combustível com o mais usado', () => {
    const use = (consumption: number, price: string) =>
      fuelUseOf([], { ...gasoline, consumption: decimal(consumption), fuelPrice: decimal(price) });
    const uses = [use(10, '6'), use(7, '4.55'), use(12, '4.8'), fuelUseOf([], nothing)];
    const compare = (...args: Parameters<typeof savingsOf>) =>
      savingsOf(...args).map(({ perKm, perYear, isCheapest }) => [
        ...[perKm?.toFixed(), perYear?.toFixed(), isCheapest],
      ]);
    expect(compare(uses, 20_000)).toEqual([
      ['0', '0', false],
      ['-0.05', '-1000', false],
      ['0.2', '4000', true],
      [undefined, undefined, false],
    ]);
    // Sem os km do ano ou sem outro para comparar, não há o que dizer.
    expect(compare(uses.slice(0, 1), null)).toEqual([['0', undefined, false]]);
  });

  it('não mede sem ter rodado', () => {
    const refuels = [1, 2, 3].map(() => refuel(1000, '10', '60'));
    expect(fuelUseOf(refuels, informed).isMeasured).toBe(false);
  });
});

describe('custo do ano', () => {
  const costs = {
    ...{ insurance: decimal(2400), vehicleTax: decimal(1200), licensing: null, otherYearly: null },
    ...{ purchasePrice: decimal(50_000), resalePrice: decimal(38_000), yearsOfUse: 5 },
    ...{ yearlyKm: 20_000, extras: [] },
  };
  const readings = (...items: [string, number][]) =>
    items.map(([date, odometer]) => ({ date, odometer }));

  it('divide seguro, IPVA e desvalorização pelos km informados', () => {
    const fixed = fixedCostOf(costs, readings(['2026-12-01', 50_000]));
    expect(fixed).toMatchObject({ kilometers: 20_000, isMeasured: false });
    expect(fixed.depreciation?.toFixed()).toBe('2400');
    expect(fixed.perYear.toFixed()).toBe('6000');
    expect(fixed.costPerKm.toFixed()).toBe('0.3');
  });

  it('sem os dados de compra e venda, não há desvalorização', () => {
    const none = { purchasePrice: null, resalePrice: null, yearsOfUse: null };
    const fixed = fixedCostOf({ ...costs, ...none }, []);
    expect(fixed.depreciation).toBeNull();
    expect(fixed.costPerKm.toFixed()).toBe('0.18');
  });

  it('soma as contas extras, com as do mês contadas doze vezes', () => {
    const extras = [
      { name: 'Financiamento', amount: decimal(900), period: 'MONTH' as const },
      { name: 'Vistoria', amount: decimal(200), period: 'YEAR' as const },
    ];
    expect(fixedCostOf({ ...costs, extras }, []).perYear.toFixed()).toBe('17000');
  });

  it('com três meses anotados, usa os km de verdade', () => {
    const real = readings(['2026-04-11', 10_000], ['2026-01-01', 0]);
    expect(measuredYearlyKm(real)).toBe(36_500);
    expect(fixedCostOf(costs, real)).toMatchObject({ kilometers: 36_500, isMeasured: true });
    expect(measuredYearlyKm(readings(['2026-01-01', 0], ['2026-03-31', 9000]))).toBeNull();
    expect(measuredYearlyKm(readings(['2026-01-01', 5], ['2026-12-01', 5]))).toBeNull();
    expect(measuredYearlyKm([])).toBeNull();
  });

  it('conta só o último ano', () => {
    const years = readings(['2023-01-01', 0], ['2025-01-01', 80_000], ['2026-01-01', 90_000]);
    expect(measuredYearlyKm(years)).toBe(10_000);
  });
});

describe('quilometragem', () => {
  const readings = [
    { date: '2026-12-01', odometer: 50_000 },
    { date: '2026-12-11', odometer: 50_700 },
  ];

  it('soma as viagens vendidas depois da última anotação', () => {
    const trips = [
      { date: '2026-11-30', kilometers: decimal(80), isAfterReading: false },
      { date: '2026-12-05', kilometers: decimal(400), isAfterReading: false },
      { date: '2026-12-12', kilometers: decimal('99.6'), isAfterReading: true },
    ];
    expect(mileageOf(readings, trips, '2026-12-21')).toEqual({
      odometer: 50_800,
      since: '2026-12-01',
      kilometers: 800,
      soldKilometers: 500,
      dailyKm: 40,
    });
  });

  it('com pouco tempo, a média usa uma semana', () => {
    expect(mileageOf(readings, [], '2026-12-02').dailyKm).toBe(100);
  });
});

describe('troca', () => {
  const oil = { installedAtKm: 50_000, lifespanKm: 10_000 };

  it.each([
    [55_000, 0, 5000, null, 'OK'],
    [59_000, 0, 1000, null, 'SOON'],
    [58_000, 200, 2000, 10, 'SOON'],
    [58_000, 100, 2000, 20, 'OK'],
    [60_000, 100, 0, 0, 'DUE'],
    [60_500, 100, -500, 0, 'DUE'],
  ])('aos %i km, com %i por dia, faltam %i', (odometer, dailyKm, remainingKm, daysLeft, status) => {
    expect(wearOf(oil, { odometer, dailyKm })).toEqual({ remainingKm, daysLeft, status });
  });

  it('no que dura muito, avisa só perto do fim', () => {
    const tires = { installedAtKm: 0, lifespanKm: 50_000 };
    expect(wearOf(tires, { odometer: 48_000, dailyKm: 0 }).status).toBe('OK');
    expect(wearOf(tires, { odometer: 49_000, dailyKm: 0 }).status).toBe('SOON');
  });
});
