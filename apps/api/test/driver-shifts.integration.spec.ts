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

interface Shift {
  id: string;
  status: string;
  trips: { id: string }[];
  sale: { entryId: string | null; titleId: string | null } | null;
  [field: string]: unknown;
}

/** Os turnos dos testes começaram há uma hora. */
const START = new Date(Date.now() - 60 * 60 * 1000);
const minutesLater = (minutes: number) =>
  new Date(START.getTime() + minutes * 60 * 1000).toISOString();
const day = todayInBrazil(START);

/** Motorista cujo carro gasta R$ 0,60 por km em gasolina e R$ 0,12 em seguro. */
async function driver() {
  const person = await new Person(test).join();
  const { companyId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async <T = { id: string }>(path: string, data: object = {}, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(data).expect(status)).body as T;
  const get = async <T>(path: string) =>
    (await person.http.get(`${base}/${path}`).expect(200)).body as T;
  const account = await post('financial-accounts', {
    ...{ name: 'Carteira', kind: 'CASH', openingBalance: '0', openingDate: '2025-01-01' },
  });
  const category = await post('financial-categories', { name: 'Corridas', kind: 'INCOME' });
  const car = await post('vehicles', {
    ...{ id: randomUUID(), name: 'Gol', odometer: 50_000 },
    fuels: [{ fuel: 'GASOLINE', consumption: '10', fuelPrice: '6' }],
  });
  await person.http
    .patch(`${base}/vehicles/${car.id}`)
    .send({ fixedCosts: { insurance: '2400', yearlyKm: 20_000 } })
    .expect(200);
  const open = (data: object = {}, status = 201) =>
    post<Shift>(
      'driver-shifts',
      { id: randomUUID(), startedAt: START.toISOString(), odometer: 50_000, ...data },
      status,
    );
  const trip = (shift: { id: string }, data: object = {}, status = 201) =>
    post<Shift>(
      `driver-shifts/${shift.id}/trips`,
      {
        ...{ id: randomUUID(), occurredAt: minutesLater(20), amount: '32', kilometers: '12' },
        ...data,
      },
      status,
    );
  const income = (data: object = {}) => ({
    ...{ id: randomUUID(), categoryId: category.id, saleDate: day },
    payment: { when: 'NOW', accountId: account.id },
    ...data,
  });
  const close = (shift: { id: string }, data: object = {}, status = 200) =>
    post<Shift>(
      `driver-shifts/${shift.id}/closing`,
      {
        ...{ id: randomUUID(), endedAt: minutesLater(50), odometer: 50_030, income: income() },
        ...data,
      },
      status,
    );
  const act = (shift: { id: string }, action: string, status = 200) =>
    post<Shift>(`driver-shifts/${shift.id}/${action}`, {}, status);
  const entries = async () =>
    (await get<{ entries: object[] }>(`financial-entries?month=${day.slice(0, 7)}`)).entries;
  const vehicle = () => get<Record<string, unknown>>(`vehicles/${car.id}`);
  return {
    ...{ person, base, post, get, car, open, trip, income, close, act, entries, vehicle },
  };
}

describe('turno', () => {
  it('soma as corridas, conta os km sem passageiro e registra a receita uma vez', async () => {
    const { open, trip, close, income, get, entries, vehicle, car } = await driver();
    const shift = await open();
    expect(shift).toMatchObject({
      ...{ status: 'OPEN', vehicle: { id: car.id, name: 'Gol' }, startOdometer: 50_000 },
      ...{ endOdometer: null, revenue: '0.00', costPerKm: '0.72', trips: [], sale: null },
    });
    await trip(shift);
    expect(await trip(shift, { amount: '18.50', kilometers: '8' })).toMatchObject({
      ...{ revenue: '50.50', kilometers: '20', emptyKilometers: null, cost: '14.40' },
      trips: [{ amount: '32.00', cost: '8.64', profit: '23.36' }, { amount: '18.50' }],
    });
    // O painel de hoje já conta as corridas, antes de fechar.
    expect(await vehicle()).toMatchObject({ odometer: 50_020, soldKilometers: 20 });
    expect(await entries()).toEqual([]);

    const sale = income();
    const closing = { id: randomUUID(), income: sale };
    const closed = {
      ...{ status: 'CLOSED', endOdometer: 50_030, kilometers: '30', emptyKilometers: '10' },
      ...{ revenue: '50.50', cost: '21.60', profit: '28.90', leftover: '32.50' },
      sale: { entryId: sale.id, titleId: null },
    };
    for (let time = 0; time < 2; time++) expect(await close(shift, closing)).toMatchObject(closed);
    expect(await entries()).toMatchObject([
      { amount: '50.50', description: 'Corridas do turno · Gol' },
    ]);
    expect(await vehicle()).toMatchObject({ odometer: 50_030, soldKilometers: 20 });
    expect(await get(`driver-shifts?month=${day.slice(0, 7)}`)).toMatchObject([closed]);
    expect(await get(`driver-shifts?month=2025-01`)).toEqual([]);
  });

  it('guarda o km do painel no fim da corrida e o confere', async () => {
    const { open, trip, close } = await driver();
    const shift = await open();
    await trip(shift, { endOdometer: 50_005 }, 400);
    const ride = { id: randomUUID(), endOdometer: 50_025 };
    for (let time = 0; time < 2; time++) {
      expect(await trip(shift, ride)).toMatchObject({
        trips: [{ kilometers: '12', endOdometer: 50_025 }],
      });
    }
    await trip(shift, { ...ride, endOdometer: 50_026 }, 409);
    await close(shift, { odometer: 50_024 }, 400);
    expect(await close(shift)).toMatchObject({ emptyKilometers: '18' });
  });

  it('mudar o custo depois não muda o lucro do turno fechado', async () => {
    const { open, trip, close, get, person, base, car } = await driver();
    const shift = await open();
    await trip(shift);
    const { profit } = await close(shift);
    await person.http
      .patch(`${base}/vehicles/${car.id}`)
      .send({ fuels: [{ fuel: 'GASOLINE', consumption: '5', fuelPrice: '6' }] })
      .expect(200);
    expect(await get(`driver-shifts/${shift.id}`)).toMatchObject({ profit });
  });

  it('o custo é o do combustível do turno, que pode mudar ao fechar', async () => {
    const { open, trip, close, act, person, base, car, vehicle } = await driver();
    const gasoline = { fuel: 'GASOLINE', consumption: '10', fuelPrice: '6' };
    const setFuels = (fuels: object[]) =>
      person.http.patch(`${base}/vehicles/${car.id}`).send({ fuels }).expect(200);
    await open({ fuel: 'GAS' }, 400);
    await setFuels([gasoline, { fuel: 'GAS', consumption: '12.5', fuelPrice: '5' }]);
    // Desgaste e seguro não mudam: 5 ÷ 12,5 + 0,12.
    expect(await vehicle()).toMatchObject({
      costPerKm: '0.72',
      fuels: [
        { vehicleCostPerKm: '0.72', vehicleVariableCostPerKm: '0.6' },
        { vehicleCostPerKm: '0.52', vehicleVariableCostPerKm: '0.4' },
      ],
    });
    const data = { id: randomUUID(), fuel: 'GAS' };
    for (let time = 0; time < 2; time++) {
      expect(await open(data)).toMatchObject({ fuel: 'GAS', costPerKm: '0.52' });
    }
    await open({ ...data, fuel: 'GASOLINE' }, 409);
    expect(await trip(data)).toMatchObject({ cost: '6.24', leftover: '27.20' });
    await close(data, { fuel: 'ETHANOL' }, 400);
    expect(await close(data)).toMatchObject({ fuel: 'GAS', cost: '15.60', leftover: '20.00' });
    await act(data, 'reopening');
    const closing = { id: randomUUID(), fuel: 'GASOLINE' };
    for (let time = 0; time < 2; time++) {
      expect(await close(data, closing)).toMatchObject({ fuel: 'GASOLINE', cost: '21.60' });
    }
    // O veículo deixou de usar o combustível com o turno aberto: vale o principal.
    const next = await open({ fuel: 'GAS', odometer: 50_030, startedAt: minutesLater(55) });
    await setFuels([gasoline]);
    expect(
      await close(next, { endedAt: minutesLater(58), odometer: 50_040, income: null }),
    ).toMatchObject({
      ...{ fuel: 'GASOLINE', costPerKm: '0.72' },
    });
  });

  it('abastecer durante o turno já muda o custo dele', async () => {
    const { open, trip, close, post, car } = await driver();
    const shift = await open();
    expect(shift).toMatchObject({ fuel: 'GASOLINE' });
    await trip(shift, { endOdometer: 50_012 });
    await post(`vehicles/${car.id}/logs`, {
      ...{ id: randomUUID(), kind: 'REFUEL', date: day, odometer: 50_015 },
      ...{ liters: '10', amount: '70' },
    });
    // R$ 7,00 ÷ 10 + 0,12.
    expect(await close(shift)).toMatchObject({ costPerKm: '0.82', cost: '24.60' });
  });

  it('a receita pode ser a receber', async () => {
    const { open, trip, close, income, entries } = await driver();
    const shift = await open();
    await trip(shift);
    const payment = { when: 'LATER', dueDate: day, installments: 1 };
    const sale = income({ payment });
    expect(await close(shift, { income: sale })).toMatchObject({ sale: { titleId: sale.id } });
    expect(await entries()).toEqual([]);
  });

  it('repetir ou enviar junto não duplica', async () => {
    const { open, trip, get } = await driver();
    const data = { id: randomUUID() };
    await Promise.all([open(data), open(data)]);
    const ride = { id: randomUUID() };
    await Promise.all([trip(data, ride), trip(data, ride)]);
    expect((await get<Shift>(`driver-shifts/${data.id}`)).trips).toHaveLength(1);
    await open({ ...data, odometer: 50_001 }, 409);
    await trip(data, { ...ride, amount: '1' }, 409);
  });

  it('um veículo só faz um turno de cada vez, e os km não contam em dois', async () => {
    const { open, close, act, vehicle } = await driver();
    const shift = await open();
    await open({ odometer: 50_010 }, 409);
    await close(shift, { income: null });
    await open({ odometer: 50_015 }, 400);
    const next = await open({ odometer: 50_030, startedAt: minutesLater(55) });
    await act(shift, 'reopening', 409);
    await act(next, 'cancellation');
    expect(await vehicle()).toMatchObject({ odometer: 50_030 });
  });

  it('confere os km, os horários e a receita ao fechar', async () => {
    const { open, trip, close, income, entries } = await driver();
    const shift = await open();
    await trip(shift);
    await trip(shift, { occurredAt: minutesLater(-1) }, 400);
    await trip(shift, { occurredAt: minutesLater(120) }, 400);
    await trip(shift, { amount: '0' }, 400);
    await trip(shift, { kilometers: '0' }, 400);
    await trip(shift, { amount: 10 }, 400);
    await close(shift, { odometer: 49_999 }, 400);
    await close(shift, { odometer: 50_010 }, 400);
    await close(shift, { endedAt: minutesLater(10) }, 400);
    await close(shift, { income: null }, 400);
    await close(shift, { income: income({ saleDate: '2025-01-10' }) }, 400);
    await close(shift, { income: income({ categoryId: randomUUID() }) }, 404);
    expect(await entries()).toEqual([]);
    await close(shift);
    await trip(shift, {}, 409);
    await close(shift, {}, 409);
  });

  it('sem corrida, fecha sem receita e não aceita uma', async () => {
    const { open, close } = await driver();
    const shift = await open();
    await close(shift, {}, 400);
    expect(await close(shift, { income: null })).toMatchObject({
      ...{ revenue: '0.00', profit: '-21.60', sale: null },
    });
  });

  it('reabrir estorna a receita, e fechar de novo registra a certa', async () => {
    const { open, trip, close, act, income, get, vehicle } = await driver();
    const shift = await open();
    const { trips } = await trip(shift, { amount: '320' });
    const sale = income();
    await close(shift, { income: sale });
    const month = day.slice(0, 7);
    for (let time = 0; time < 2; time++) {
      expect(await act(shift, 'reopening')).toMatchObject({ status: 'OPEN', sale: null });
    }
    expect(await vehicle()).toMatchObject({ odometer: 50_012 });
    await act(shift, `trips/${trips[0]!.id}/cancellation`);
    await trip(shift);
    // O lançamento estornado não pode ser usado outra vez.
    await close(shift, { income: sale }, 409);
    expect(await close(shift)).toMatchObject({ status: 'CLOSED', revenue: '32.00' });
    const result = await get<{ income: { total: string } }>(`financial-result?month=${month}`);
    expect(JSON.stringify(result)).toContain('32.00');
    expect(JSON.stringify(result)).not.toContain('320.00');
  });

  it('cancela o que foi aberto por engano, e o km do turno só muda por ele', async () => {
    const { open, trip, act, close, post, car, get } = await driver();
    const shift = await open();
    await post(`vehicles/${car.id}/logs/${shift.id}/cancellation`, {}, 409);
    const { trips } = await trip(shift);
    await act(shift, 'cancellation', 409);
    await act(shift, `trips/${trips[0]!.id}/cancellation`);
    for (let time = 0; time < 2; time++) {
      expect(await act(shift, 'cancellation')).toMatchObject({ status: 'CANCELLED' });
    }
    expect(await get(`driver-shifts?month=${day.slice(0, 7)}`)).toEqual([]);
    await close(shift, {}, 409);
    await act(shift, 'reopening', 409);
    await open();
  });

  it('sem o custo do veículo, mostra a receita e não inventa lucro', async () => {
    const { open, trip, post } = await driver();
    const bike = await post('vehicles', {
      ...{ id: randomUUID(), name: 'Moto', fuels: [{ fuel: 'GASOLINE' }], odometer: 100 },
    });
    const shift = await open({ vehicleId: bike.id, odometer: 100 });
    expect(await trip(shift)).toMatchObject({ revenue: '32.00', cost: null, profit: null });
  });

  it('sem veículo cadastrado, avisa', async () => {
    const person = await new Person(test).join();
    const { companyId } = await person.registerCompany();
    await person.http
      .post(`/v1/companies/${companyId}/driver-shifts`)
      .send({ id: randomUUID(), startedAt: START.toISOString(), odometer: 1 })
      .expect(400);
  });
});

it('a meta do dia soma as contas fixas ao que a pessoa quer ganhar', async () => {
  const { person, base, post, get } = await driver();
  expect(await get('driver-goal')).toEqual({
    ...{ monthlyIncome: null, daysPerMonth: null, monthlyBills: '0.00' },
    ...{ dailyMinimum: null, dailyTarget: null },
  });
  const rent = await post('financial-categories', { name: 'Aluguel', kind: 'EXPENSE' });
  await post('recurring-titles', {
    ...{ id: randomUUID(), categoryId: rent.id, amount: '1000', description: 'Aluguel' },
    startDate: todayInBrazil(),
  });
  const set = (data: object, status: number) =>
    person.http.put(`${base}/driver-goal`).send(data).expect(status);
  await set({ monthlyIncome: '4000', daysPerMonth: 0 }, 400);
  await set({ monthlyIncome: '-1', daysPerMonth: 24 }, 400);
  const { body } = await set({ monthlyIncome: '4000', daysPerMonth: 24 }, 200);
  expect(body).toMatchObject({
    monthlyBills: '1000.00',
    dailyMinimum: '41.67',
    dailyTarget: '208.33',
  });
});
