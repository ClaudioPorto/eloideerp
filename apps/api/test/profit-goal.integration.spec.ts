import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { todayInBrazil } from '../src/shared/time/civil-date.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Goal {
  companyCosts: { charges: string; total: string };
  vehicles: Record<string, string | null>[];
  products: { productId: string; price: string | null }[];
  [field: string]: unknown;
}

async function company() {
  const person = await new Person(test).join();
  const { companyId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const send = async <T = { id: string }>(
    method: 'post' | 'patch' | 'put',
    path: string,
    data: object,
    status = 200,
  ) => (await person.http[method](`${base}/${path}`).send(data).expect(status)).body as T;
  const goal = async () => (await person.http.get(`${base}/profit-goal`).expect(200)).body as Goal;
  const setGoal = (data: object, status?: number) => send<Goal>('put', 'profit-goal', data, status);
  const product = async (data: object) =>
    (await send('post', 'products', { name: randomUUID(), kind: 'SERVICE', ...data }, 201)).id;
  const bill = async (description: string, amount: string) => {
    const category = await send(
      'post',
      'financial-categories',
      { name: description, kind: 'EXPENSE' },
      201,
    );
    await send(
      'post',
      'recurring-titles',
      {
        ...{ id: randomUUID(), categoryId: category.id, amount, description },
        startDate: todayInBrazil(),
      },
      201,
    );
  };
  /** R$ 0,60 de gasolina por km, R$ 2.400,00 de seguro por ano e 100 km por dia. */
  const vehicle = async (fixedCosts: object = {}) => {
    const { id } = await send(
      'post',
      'vehicles',
      {
        ...{ id: randomUUID(), name: 'Gol', odometer: 50_000 },
        fuels: [{ fuel: 'GASOLINE', consumption: '10', fuelPrice: '6' }],
      },
      201,
    );
    const costs = { insurance: '2400', dailyKm: 100, ...fixedCosts };
    await send('patch', `vehicles/${id}`, { fixedCosts: costs });
    return id;
  };
  const salary = () => send('put', 'driver-goal', { monthlyIncome: '4000', daysPerMonth: 20 });
  return { person, base, send, goal, setGoal, product, bill, vehicle, salary };
}

describe('lucro desejado', () => {
  it('começa vazio, guarda o que foi informado e recusa o que não dá para entender', async () => {
    const { goal, setGoal } = await company();
    expect(await goal()).toMatchObject({
      ...{ profitPercent: null, hoursPerDay: null, vehicles: [], products: [] },
    });
    for (const profitPercent of ['-1', '1000.01', '10.555', 30, null]) {
      await setGoal({ profitPercent }, 400);
    }
    for (const hoursPerDay of ['0', '24.5', 8]) {
      await setGoal({ profitPercent: '30', hoursPerDay }, 400);
    }
    const saved = { profitPercent: '30', hoursPerDay: '7.5' };
    expect(await setGoal(saved)).toMatchObject(saved);
    expect(await setGoal({ profitPercent: '12.5' })).toMatchObject({
      ...{ profitPercent: '12.5', hoursPerDay: '7.5' },
    });
    expect(await setGoal({ profitPercent: '12.5', hoursPerDay: null })).toMatchObject({
      hoursPerDay: null,
    });
  });

  it('usa o custo de tudo por km para chegar ao ganho por km, dia, hora e minuto', async () => {
    const { setGoal, bill, vehicle, salary } = await company();
    await salary();
    await vehicle();
    await bill('Internet', '1000');
    const { companyCosts, vehicles } = await setGoal({ profitPercent: '50', hoursPerDay: '8' });
    expect(companyCosts).toMatchObject({ bills: '1000.00', salary: '4000.00' });
    // 20 dias de 100 km: o que a empresa paga por mês é dividido por 2.000 km.
    const cost = 0.7 + Number(companyCosts.total) / 2000;
    const [car] = vehicles;
    expect(car).toMatchObject({ vehicleCostPerKm: '0.7', kilometersPerDay: 100 });
    expect(Number(car!.costPerKm)).toBeCloseTo(cost, 5);
    expect(Number(car!.pricePerKm)).toBeCloseTo(cost * 1.5, 5);
    expect(Number(car!.perDay)).toBeCloseTo(cost * 150, 1);
    expect(Number(car!.perHour)).toBeCloseTo((cost * 150) / 8, 1);
    expect(Number(car!.perMinute)).toBeCloseTo((cost * 150) / 480, 1);
  });

  it('o salário e o DAS que já estão no veículo não contam de novo', async () => {
    const { setGoal, bill, vehicle, salary } = await company();
    await salary();
    const outside = await setGoal({ profitPercent: '0' });
    await vehicle({ includesSalary: true });
    await bill('DAS do MEI', '100');
    await bill('Internet', '200');
    const inside = await setGoal({ profitPercent: '0' });
    expect(inside).toMatchObject({
      isSalaryInVehicle: true,
      companyCosts: { bills: '200.00', salary: null, charges: '0.00', total: '200.00' },
    });
    // Dentro ou fora do veículo, o custo de tudo é o mesmo.
    const cost = 0.7 + (Number(outside.companyCosts.total) + 200) / 2000;
    expect(Number(inside.vehicles[0]!.costPerKm)).toBeCloseTo(cost, 5);
  });

  it('a conta fixa que veio do veículo não conta de novo', async () => {
    const { send, setGoal, bill, vehicle, salary } = await company();
    await salary();
    const bills = (goal: Goal) => goal.companyCosts;
    await bill('Internet', '200');
    const id = await vehicle({
      extras: [
        {
          ...{ name: 'Garagem', amount: '300', period: 'MONTH' },
          bill: { nextDueDate: todayInBrazil(), installments: null },
        },
      ],
    });
    const active = await setGoal({ profitPercent: '30' });
    expect(bills(active)).toMatchObject({ bills: '200.00' });
    // R$ 300,00 por mês em 2.000 km.
    expect(active.vehicles[0]).toMatchObject({ vehicleCostPerKm: '0.85' });
    // Com o veículo arquivado, a conta que continua é da empresa.
    await send('patch', `vehicles/${id}`, { archived: true });
    expect(bills(await setGoal({ profitPercent: '30' }))).toMatchObject({ bills: '500.00' });
  });

  it('com a parcela inteira, o custo por km é o que se precisa faturar', async () => {
    const { person, base, setGoal, vehicle, salary } = await company();
    await salary();
    const loss = { purchasePrice: '60000', resalePrice: '36000', yearsOfUse: 10 };
    const id = await vehicle({
      ...{ ...loss, includesSalary: true },
      extras: [
        {
          ...{ name: 'Financiamento', amount: '2000', period: 'MONTH' },
          bill: { nextDueDate: todayInBrazil(), installments: { total: 24, paid: 0 } },
        },
      ],
    });
    const financed = (await setGoal({ profitPercent: '0' })).vehicles[0]!;
    expect(financed.billsPerKm).toBe(financed.costPerKm);
    const { body: daily } = await person.http.get(`${base}/driver-goal`).expect(200);
    // É a meta do dia, a menos do arredondamento de cada conta.
    expect(Number(financed.perDay)).toBeCloseTo(Number(daily.driving.revenue), 1);
    // Sem parcelas, os R$ 2.400,00 de perda por ano voltam: são R$ 0,10 por km.
    await person.http
      .patch(`${base}/vehicles/${id}`)
      .send({ fixedCosts: { ...loss, insurance: '2400', dailyKm: 100, extras: [] } })
      .expect(200);
    const paidOff = (await setGoal({ profitPercent: '0' })).vehicles[0]!;
    expect(Number(paidOff.costPerKm) - Number(paidOff.billsPerKm)).toBeCloseTo(0.1, 5);
  });

  it('sugere o preço de cada item vendido, com o lucro dele ou o da empresa', async () => {
    const { send, setGoal, goal, product, vehicle } = await company();
    const usual = await product({ cost: '10' });
    const own = await product({ cost: '10', profitPercent: '100' });
    const unknown = await product({});
    await product({ cost: '10', forSale: false });
    const trip = await product({ unit: 'KILOMETER', price: '3' });
    // Sem o da empresa, só vale o próprio.
    expect((await goal()).products).toMatchObject([{ productId: own, price: '20.00' }]);
    await vehicle();
    const { products, vehicles } = await setGoal({ profitPercent: '30' });
    const find = (id: string) => products.find(({ productId }) => productId === id);
    expect(products).toHaveLength(4);
    expect(find(usual)).toMatchObject({ profitPercent: '30', isOwn: false, price: '13.00' });
    expect(find(own)).toMatchObject({ profitPercent: '100', isOwn: true, price: '20.00' });
    expect(find(unknown)).toMatchObject({ cost: null, price: null });
    expect(find(trip)).toMatchObject({ isFromVehicle: true, cost: vehicles[0]!.costPerKm });
    expect(Number(find(trip)!.price)).toBeCloseTo(Number(vehicles[0]!.pricePerKm), 1);

    await send('patch', `products/${own}`, { profitPercent: null });
    expect((await goal()).products.find(({ productId }) => productId === own)).toMatchObject({
      ...{ isOwn: false, price: '13.00' },
    });
    await send('patch', `products/${own}`, { profitPercent: '1001' }, 400);
  });
});
