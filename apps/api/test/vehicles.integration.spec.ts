import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dueDateAfter } from '../src/modules/financial/titles/installments.ts';
import { addDays, todayInBrazil } from '../src/shared/time/civil-date.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Part {
  id: string;
  [field: string]: unknown;
}

interface Vehicle {
  id: string;
  isMain: boolean;
  odometer: number;
  costPerKm: string | null;
  parts: Part[];
  [field: string]: unknown;
}

const today = todayInBrazil();
const daysAgo = (days: number) => addDays(today, -days);

const inInstallments = (total: number, paid: number, nextDueDate = addDays(today, 5)) => ({
  nextDueDate,
  installments: { total, paid },
});
const FINANCING = {
  ...{ name: 'Financiamento', amount: '900', period: 'MONTH' },
  bill: inInstallments(48, 12),
};

const GASOLINE = { fuel: 'GASOLINE', consumption: '10', fuelPrice: '6' };

/** Motorista com carro, óleo a cada 10.000 km e quatro pneus que duram 50.000 km. */
async function driver() {
  const person = await new Person(test).join();
  const { companyId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const send = async <T = { id: string }>(
    method: 'post' | 'patch' | 'put',
    path: string,
    data: object = {},
    status = 200,
  ) => (await person.http[method](`${base}/${path}`).send(data).expect(status)).body as T;
  const get = async <T>(path: string) =>
    (await person.http.get(`${base}/${path}`).expect(200)).body as T;
  const vehicle = (data: object = {}, status = 201) =>
    send<Vehicle>(
      'post',
      'vehicles',
      {
        ...{ id: randomUUID(), name: 'Gol', fuels: [{ fuel: 'GASOLINE' }], odometer: 50_000 },
        ...data,
      },
      status,
    );
  const car = await vehicle({ fuels: [GASOLINE] });
  const path = `vehicles/${car.id}`;
  const part = (data: object, status = 201) =>
    send<Vehicle>('post', `${path}/parts`, { id: randomUUID(), quantity: '1', ...data }, status);
  const log = (data: object, status = 201) =>
    send<Vehicle>('post', `${path}/logs`, { id: randomUUID(), date: today, ...data }, status);
  const read = () => get<Vehicle>(path);
  return { person, base, send, get, vehicle, car, path, part, log, read };
}

const OIL = { name: 'Troca de óleo', unitCost: '400', lifespanKm: 10_000 };
const TIRES = { name: 'Pneus', quantity: '4', unitCost: '400', lifespanKm: 50_000 };

describe('veículos', () => {
  it('soma o combustível e o desgaste em cada km', async () => {
    const { car, part, person, base } = await driver();
    expect(car).toMatchObject({ isMain: true, odometer: 50_000, costPerKm: '0.6', parts: [] });
    await part({ ...OIL, installedAtKm: 45_000 });
    const { costPerKm, parts } = await part(TIRES);
    expect(costPerKm).toBe('0.672');
    expect(parts).toMatchObject([
      { name: 'Troca de óleo', costPerKm: '0.04', remainingKm: 5000, status: 'OK' },
      { name: 'Pneus', costPerKm: '0.032', installedAtKm: 50_000, remainingKm: 50_000 },
    ]);
    const { body } = await person.http.get(`${base}/vehicles`).expect(200);
    expect(body).toMatchObject([{ id: car.id, costPerKm: '0.672' }]);
  });

  it('só um é o principal, e nunca um arquivado', async () => {
    const { send, get, vehicle, car, path } = await driver();
    const van = await vehicle({ name: 'Kombi', plate: 'abc-1d23' });
    expect(van).toMatchObject({ isMain: false, plate: 'ABC1D23', costPerKm: null });
    const main = async () =>
      (await get<Vehicle[]>('vehicles')).filter(({ isMain }) => isMain).map(({ id }) => id);
    await send('patch', `vehicles/${van.id}`, { isMain: true });
    expect(await main()).toEqual([van.id]);
    await send('patch', `vehicles/${van.id}`, { archived: true });
    expect(await main()).toEqual([car.id]);
    await send('patch', `vehicles/${van.id}`, { isMain: true }, 409);
    await send('patch', path, { archived: true });
    expect(await main()).toEqual([]);
    await send('patch', `vehicles/${van.id}`, { archived: false });
    expect(await main()).toEqual([van.id]);
  });

  it('repetir o cadastro não duplica', async () => {
    const { vehicle, get } = await driver();
    const data = { id: randomUUID(), name: 'Moto', fuels: [GASOLINE], odometer: 10 };
    await Promise.all([vehicle(data), vehicle(data)]);
    expect(await get<Vehicle[]>('vehicles')).toHaveLength(2);
  });

  it('recusa dados inválidos', async () => {
    const { vehicle, part, send, path } = await driver();
    await vehicle({ plate: '123' }, 400);
    await vehicle({ odometer: 10.5 }, 400);
    await vehicle({ fuels: [{ fuel: 'GASOLINE', consumption: '0' }] }, 400);
    await vehicle({ fuels: [{ fuel: 'ÁGUA' }] }, 400);
    await vehicle({ fuels: [] }, 400);
    await vehicle({ fuels: [GASOLINE, GASOLINE] }, 400);
    await vehicle({ fuels: [GASOLINE, { fuel: 'FLEX' }] }, 400);
    await vehicle({ fuels: [{ ...GASOLINE, productId: randomUUID() }] }, 404);
    await part({ ...OIL, lifespanKm: 0 }, 400);
    await part({ ...OIL, installedAtKm: 50_001 }, 400);
    await part({ ...OIL, productId: randomUUID() }, 404);
    await send('patch', path, {}, 400);
    await send('patch', path, { isMain: false }, 400);
    await send('patch', `vehicles/${randomUUID()}`, { name: 'X' }, 404);
  });
});

describe('combustíveis', () => {
  const ETHANOL = { fuel: 'ETHANOL', consumption: '7', fuelPrice: '4.55' };
  const GAS = { fuel: 'GAS', consumption: '12', fuelPrice: '4.8' };
  const YEAR = { insurance: '1200', yearlyKm: 20_000 };

  it('compara o custo por km e quanto se economiza com cada um', async () => {
    const { send, path } = await driver();
    const fuels = [GASOLINE, ETHANOL, GAS];
    const car = await send<Vehicle>('patch', path, { fuels, fixedCosts: YEAR });
    expect(car).toMatchObject({
      ...{ fuel: 'GASOLINE', variableCostPerKm: '0.6' },
      fuels: [
        { fuel: 'GASOLINE', use: { costPerKm: '0.6' }, savingPerKm: '0', isCheapest: false },
        { fuel: 'ETHANOL', use: { costPerKm: '0.65' }, savingPerKm: '-0.05' },
        { fuel: 'GAS', savingPerKm: '0.2', yearlySaving: '4000.00', isCheapest: true },
      ],
    });
    // Outro mais usado muda o custo por km. Repetir não muda nada.
    for (let time = 0; time < 2; time++) {
      expect(await send('patch', path, { fuels: [GAS, GASOLINE] })).toMatchObject({
        ...{ fuel: 'GAS', variableCostPerKm: '0.4' },
        fuels: [{ fuel: 'GAS' }, { fuel: 'GASOLINE', savingPerKm: '-0.2' }],
      });
    }
    expect(await send('patch', path, { name: 'Gol branco' })).toMatchObject({
      fuels: [{ fuel: 'GAS' }, { fuel: 'GASOLINE' }],
    });
  });

  it('cada abastecimento conta para o seu combustível', async () => {
    const { send, path, log, get } = await driver();
    await send('patch', path, { fuels: [GASOLINE, ETHANOL] });
    const refuel = { kind: 'REFUEL', liters: '40', amount: '160' };
    await log({ ...refuel, fuel: 'ETHANOL', odometer: 50_000 });
    await log({ ...refuel, fuel: 'ETHANOL', odometer: 50_300 });
    const car = await log({ ...refuel, fuel: 'ETHANOL', odometer: 50_640 });
    expect(car).toMatchObject({
      fuelUse: { price: '6', priceSource: 'INFORMED' },
      fuels: [
        { fuel: 'GASOLINE' },
        { use: { consumption: '8', price: '4', costPerKm: '0.5', isMeasured: true } },
      ],
    });
    await log({ ...refuel, fuel: 'DIESEL', odometer: 50_700 }, 400);
    // O app antigo não diz qual: é o mais usado.
    await log({ ...refuel, odometer: 50_700 });
    const logs = await get<object[]>(`${path}/logs`);
    expect(logs.slice(0, 2)).toMatchObject([{ fuel: 'GASOLINE' }, { fuel: 'ETHANOL' }]);
  });

  it('usa o preço do produto do cadastro', async () => {
    const { send, path, log } = await driver();
    const product = await send(
      'post',
      'products',
      { kind: 'PRODUCT', forSale: false, name: 'Gasolina', unit: 'LITER', cost: '6.50' },
      201,
    );
    await send('patch', path, { fuels: [{ ...GASOLINE, productId: product.id }] });
    const refuel = { kind: 'REFUEL', liters: '40', amount: '280', odometer: 50_100 };
    expect(await log(refuel)).toMatchObject({
      fuelUse: { price: '6.5', priceSource: 'PRODUCT', costPerKm: '0.65' },
      fuels: [{ product: { id: product.id, name: 'Gasolina' } }],
    });
  });
});

describe('custo pelo cadastro', () => {
  it('o item usa o custo do produto e acompanha quando ele muda', async () => {
    const { send, part, read, path } = await driver();
    const tire = { kind: 'PRODUCT', forSale: false, name: 'Pneu aro 14' };
    const { id } = await send('post', 'products', { ...tire, cost: '500' }, 201);
    expect(await part({ ...TIRES, productId: id })).toMatchObject({
      parts: [{ unitCost: '500.00', isCostFromProduct: true, costPerKm: '0.04' }],
    });
    await send('patch', `products/${id}`, { cost: '600' });
    const { parts } = await read();
    expect(parts).toMatchObject([{ unitCost: '600.00', costPerKm: '0.048' }]);
    // Quem escolhe um item com custo não precisa repetir o valor.
    const bare = { name: 'Estepe', lifespanKm: 50_000 };
    expect((await part({ ...bare, productId: id })).parts[1]).toMatchObject({
      unitCost: '600.00',
    });
    await part(bare, 400);
    // Sem o vínculo, volta o valor do próprio item.
    expect(await send('patch', `${path}/parts/${parts[0]!.id}`, { productId: null })).toMatchObject(
      { parts: [{ unitCost: '400.00', isCostFromProduct: false }, { isCostFromProduct: true }] },
    );
  });

  it('a troca de um serviço tira do estoque o que a ficha técnica pede', async () => {
    const { send, get, part, log, path } = await driver();
    const oil = await send(
      'post',
      'products',
      { kind: 'PRODUCT', forSale: false, name: 'Óleo 5W30', unit: 'LITER', cost: '50' },
      201,
    );
    const movement = { id: randomUUID(), kind: 'ENTRY', quantity: '10' };
    await send('post', `products/${oil.id}/stock-movements`, movement);
    const service = await send(
      'post',
      'products',
      { kind: 'SERVICE', forSale: false, name: 'Troca de óleo' },
      201,
    );
    const recipe = { yield: '1', items: [{ productId: oil.id, quantity: '4' }] };
    await send('put', `products/${service.id}/recipe`, recipe);
    const { parts } = await part({ ...OIL, productId: service.id });
    expect(parts).toMatchObject([
      { unitCost: '200.00', costPerKm: '0.02', product: { tracksStock: false } },
    ]);
    const id = randomUUID();
    await log({ id, kind: 'REPLACEMENT', partId: parts[0]!.id, odometer: 50_100 });
    const stock = async () => (await get<{ stock: string }>(`products/${oil.id}`)).stock;
    expect(await stock()).toBe('6');
    await send('post', `${path}/logs/${id}/cancellation`);
    expect(await stock()).toBe('10');
  });
});

describe('custo fixo', () => {
  const YEARLY = {
    ...{ insurance: '2400', vehicleTax: '1200' },
    ...{ purchasePrice: '50000', resalePrice: '38000', yearsOfUse: 5, yearlyKm: 20_000 },
  };

  it('entra no custo de cada km, separado do que se gasta rodando', async () => {
    const { send, path, get } = await driver();
    const change = { fixedCosts: YEARLY };
    const car = await send<Vehicle>('patch', path, change);
    expect(car).toMatchObject({
      ...{ variableCostPerKm: '0.6', costPerKm: '0.9' },
      fixedCosts: {
        ...{ insurance: '2400.00', licensing: null, yearlyDepreciation: '2400.00' },
        ...{ perYear: '6000.00', kilometers: 20_000, isMeasured: false, costPerKm: '0.3' },
      },
    });
    // Mudar o resto do cadastro não mexe nos custos do ano.
    expect(await send('patch', path, { name: 'Gol branco' })).toMatchObject({ costPerKm: '0.9' });
    // Nada disso é pagamento.
    expect(await get('financial-titles')).toMatchObject({ titles: [] });
    expect(await send('patch', path, { fixedCosts: null })).toMatchObject({
      ...{ fixedCosts: null, costPerKm: '0.6' },
    });
  });

  it('aceita financiamento, salário e outras contas, por mês ou por ano', async () => {
    const { send, path } = await driver();
    const extras = [
      { name: 'Financiamento', amount: '900', period: 'MONTH' },
      { name: 'Garagem', amount: '1200', period: 'YEAR' },
    ];
    const only = { yearlyKm: 20_000, extras };
    expect(await send('patch', path, { fixedCosts: only })).toMatchObject({
      costPerKm: '1.2',
      fixedCosts: {
        ...{ insurance: null, perYear: '12000.00', costPerKm: '0.6' },
        extras: [
          { name: 'Financiamento', amount: '900.00', perYear: '10800.00' },
          { name: 'Garagem', amount: '1200.00', perYear: '1200.00' },
        ],
      },
    });
    // Quem não conhece as contas extras não as apaga.
    expect(await send('patch', path, { fixedCosts: YEARLY })).toMatchObject({
      fixedCosts: { perYear: '18000.00' },
    });
    expect(await send('patch', path, { fixedCosts: { ...YEARLY, extras: [] } })).toMatchObject({
      fixedCosts: { perYear: '6000.00', extras: [] },
    });
    await send('patch', path, { fixedCosts: { ...YEARLY, extras } });
    expect(await send('patch', path, { fixedCosts: null })).toMatchObject({ fixedCosts: null });
    expect(await send('patch', path, { fixedCosts: YEARLY })).toMatchObject({
      fixedCosts: { extras: [] },
    });
  });

  it('usa os km de verdade quando há três meses anotados', async () => {
    const { send, path, log } = await driver();
    await send('patch', path, { fixedCosts: YEARLY });
    expect(await log({ kind: 'READING', odometer: 40_000, date: daysAgo(100) })).toMatchObject({
      fixedCosts: { kilometers: 36_500, isMeasured: true, costPerKm: '0.164384' },
    });
  });

  it.each([
    [{ yearlyKm: 20_000 }],
    [{ insurance: '2400' }],
    [{ insurance: '-1', yearlyKm: 20_000 }],
    [{ insurance: '2400', yearlyKm: 0 }],
    [{ insurance: '2400', dailyKm: 0 }],
    [{ purchasePrice: '50000', yearlyKm: 20_000 }],
    [{ ...YEARLY, resalePrice: '50001' }],
    [{ ...YEARLY, yearsOfUse: 0 }],
    [{ yearlyKm: 20_000, extras: [] }],
    [{ ...YEARLY, extras: [{ name: ' ', amount: '10', period: 'MONTH' }] }],
    [{ ...YEARLY, extras: [{ name: 'Garagem', amount: '0', period: 'MONTH' }] }],
    [{ ...YEARLY, extras: [{ name: 'Garagem', amount: '10', period: 'DAY' }] }],
    [{ ...YEARLY, extras: [{ ...FINANCING, period: 'YEAR' }] }],
    [{ ...YEARLY, extras: [{ ...FINANCING, bill: { nextDueDate: addDays(today, 500) } }] }],
    [{ ...YEARLY, extras: [{ ...FINANCING, bill: inInstallments(48, 48) }] }],
    [{ ...YEARLY, extras: [{ ...FINANCING, bill: inInstallments(481, 0) }] }],
    [{ ...YEARLY, extras: [{ ...FINANCING, financedAmount: '50000' }] }],
    [{ ...YEARLY, extras: [{ ...FINANCING, bill: null, financedAmount: '30000' }] }],
  ])('recusa %o', async (fixedCosts) => {
    const { send, path } = await driver();
    await send('patch', path, { fixedCosts }, 400);
  });
});

describe('contas do veículo no Financeiro', () => {
  interface Extra {
    name: string;
    bill: { recurringTitleId: string; nextDueDate: string; installments: object | null } | null;
  }
  interface Title {
    id: string;
    description: string;
    dueDate: string;
    amount: string;
    status: string;
  }

  async function withBills() {
    const made = await driver();
    const { send, get, path } = made;
    const save = async (extras: object[] | null, costs: object = {}) => {
      const fixedCosts = extras && { yearlyKm: 20_000, ...costs, extras };
      const { fixedCosts: saved } = await send<{
        fixedCosts: { perYear: string; extras: Extra[] } | null;
      }>('patch', path, { fixedCosts });
      return saved;
    };
    const titles = async () => {
      const { titles } = await get<{ titles: Title[] }>('financial-titles');
      return titles.map(({ description, dueDate, amount }) => [description, dueDate, amount]);
    };
    const pay = async () => {
      const { titles } = await get<{ titles: Title[] }>('financial-titles');
      const account = await send('post', 'financial-accounts', CASH(), 201);
      const { id, amount } = titles[0]!;
      const data = { id: randomUUID(), accountId: account.id, amount, paymentDate: today };
      await send('post', `financial-titles/${id}/settlements`, data, 201);
    };
    const read = async () =>
      (await get<{ fixedCosts: { perYear: string; extras: Extra[] } }>(path)).fixedCosts;
    return { ...made, save, titles, pay, read };
  }
  const CASH = () => ({
    ...{ name: `Caixa ${randomUUID()}`, kind: 'CASH', openingBalance: '0' },
    openingDate: today,
  });

  it('o financiamento vira conta fixa e segue de onde a pessoa parou', async () => {
    const { save, titles, pay, read, get, send } = await withBills();
    const next = addDays(today, 5);
    const last = dueDateAfter(next, 35);
    const installments = { total: 48, paid: 12, lastDueDate: last };
    const saved = await save([FINANCING]);
    expect(saved).toMatchObject({
      perYear: '10800.00',
      extras: [{ amount: '900.00', bill: { nextDueDate: next, installments } }],
    });
    expect(await titles()).toEqual([['Financiamento · Gol (13/48)', next, '900.00']]);
    const { recurringTitleId } = saved!.extras[0]!.bill!;
    expect(await get('recurring-titles')).toMatchObject([
      { id: recurringTitleId, installments, vehicle: { name: 'Gol' } },
    ]);

    // Repetir, com o que veio da API ou não, e o app antigo, que não conhece as parcelas.
    await save([FINANCING]);
    await save(saved!.extras);
    const old = { name: 'Financiamento', amount: '900', period: 'MONTH' };
    expect(await save([old])).toEqual(saved);
    expect(await titles()).toHaveLength(1);

    await pay();
    expect(await read()).toMatchObject({
      extras: [
        {
          bill: { nextDueDate: dueDateAfter(next, 1), installments: { ...installments, paid: 13 } },
        },
      ],
    });
    // Mudar o valor no Financeiro muda o custo do veículo.
    await send('patch', `recurring-titles/${recurringTitleId}`, { amount: '950' });
    expect(await read()).toMatchObject({ perYear: '11400.00', extras: [{ amount: '950.00' }] });
    // Parar de repetir lá tira a conta daqui.
    await send('post', `recurring-titles/${recurringTitleId}/end`);
    expect(await read()).toMatchObject({ perYear: '0.00', extras: [] });
  });

  it('corrigir as parcelas troca o que ainda não foi pago, sem repetir o mês', async () => {
    const { save, titles, get } = await withBills();
    const late = addDays(today, -3);
    await save([{ ...FINANCING, bill: inInstallments(48, 12, late) }]);
    expect((await titles())[0]).toEqual(['Financiamento · Gol (13/48)', late, '900.00']);
    const before = (await titles()).length;
    const fixed = { ...FINANCING, amount: '910', bill: inInstallments(60, 20, late) };
    await save([fixed]);
    expect((await titles())[0]).toEqual(['Financiamento · Gol (21/60)', late, '910.00']);
    expect(await titles()).toHaveLength(before);
    expect(await get('recurring-titles')).toHaveLength(1);
    // Tirar a conta deixa só o que já venceu.
    await save([], { insurance: '2400' });
    expect(await titles()).toEqual([['Financiamento · Gol (21/60)', late, '910.00']]);
    expect(await get('recurring-titles')).toEqual([]);
  });

  it('para na última parcela e, com tudo pago, sai do custo do veículo', async () => {
    const { save, titles, pay, read } = await withBills();
    const next = addDays(today, -20);
    await save([{ ...FINANCING, bill: inInstallments(3, 1, next) }]);
    expect((await titles()).map(([description]) => description)).toEqual([
      'Financiamento · Gol (2/3)',
      'Financiamento · Gol (3/3)',
    ]);
    await pay();
    expect(await read()).toMatchObject({ extras: [{ bill: { installments: { paid: 2 } } }] });
    await pay();
    expect(await read()).toMatchObject({ extras: [] });
    expect(await titles()).toEqual([]);
  });

  it('a conta sem número de parcelas repete sem limite', async () => {
    const { save, titles, get } = await withBills();
    const garage = { name: 'Garagem', amount: '150', period: 'MONTH' };
    // Uma conta antiga só entra no custo. Com o vencimento, vira conta fixa.
    expect(await save([garage])).toMatchObject({ extras: [{ bill: null }] });
    expect(await titles()).toEqual([]);
    const bill = { nextDueDate: today };
    expect(await save([{ ...garage, bill }])).toMatchObject({
      extras: [{ bill: { nextDueDate: today, installments: null } }],
    });
    expect((await titles())[0]).toEqual(['Garagem · Gol', today, '150.00']);
    expect(await get('recurring-titles')).toMatchObject([
      { installments: null, category: { name: 'Contas do veículo' } },
    ]);
    // Tirar todos os custos do ano também para a conta fixa.
    expect(await save(null)).toBeNull();
    expect(await get('recurring-titles')).toEqual([]);
  });

  it('entra uma vez só na meta, com a parcela inteira', async () => {
    const { save, get } = await withBills();
    const depreciation = { purchasePrice: '50000', resalePrice: '30000', yearsOfUse: 5 };
    const extras = [{ ...FINANCING, financedAmount: '30000' }];
    // Enquanto há parcelas, a perda de R$ 4.000,00 por ano aparece, mas não soma.
    const saved = {
      ...{ perYear: '10800.00', yearlyDepreciation: '4000.00', countsDepreciation: false },
      extras: [{ perYear: '10800.00', financedAmount: '30000.00' }],
    };
    expect(await save(extras, depreciation)).toMatchObject(saved);
    // O valor financiado não é mais perguntado, e o que já estava guardado fica.
    expect(await save([FINANCING], depreciation)).toMatchObject(saved);
    expect(await get('driver-goal')).toMatchObject({
      ...{ recurringBills: '900.00', monthlyBills: '900.00', vehicleBills: [] },
    });
    // Sem parcelas, a perda de valor volta para o custo.
    expect(await save([], depreciation)).toMatchObject({
      ...{ perYear: '4000.00', countsDepreciation: true },
    });
  });
});

describe('registros por km', () => {
  it('mede o consumo pelos abastecimentos', async () => {
    const { log, read } = await driver();
    const refuel = { kind: 'REFUEL', liters: '40', amount: '280' };
    await log({ ...refuel, odometer: 50_000 });
    expect(await read()).toMatchObject({
      fuelUse: { consumption: '10', price: '7', costPerKm: '0.7', isMeasured: false },
    });
    await log({ ...refuel, odometer: 50_500 });
    expect(await log({ ...refuel, odometer: 51_000 })).toMatchObject({
      ...{ odometer: 51_000, kilometers: 1000, soldKilometers: 0 },
      fuelUse: { consumption: '12.5', price: '7', costPerKm: '0.56', isMeasured: true },
      costPerKm: '0.56',
    });
  });

  it('a troca recomeça a contagem, tira do estoque e muda o valor', async () => {
    const { send, get, part, log, path, read } = await driver();
    const tire = await send(
      'post',
      'products',
      { kind: 'PRODUCT', forSale: false, name: 'Pneu aro 14' },
      201,
    );
    const stock = async () => (await get<{ stock: string | null }>(`products/${tire.id}`)).stock;
    const { parts } = await part({ ...TIRES, productId: tire.id, installedAtKm: 5000 });
    const partId = parts[0]!.id;
    const replacement = { id: randomUUID(), kind: 'REPLACEMENT', partId, odometer: 54_600 };
    // Quem nunca teve estoque continua sem controle.
    const first = await log(replacement);
    expect(first.parts[0]).toMatchObject({ installedAtKm: 54_600, remainingKm: 50_000 });
    expect(await stock()).toBeNull();
    await send('post', `${path}/logs/${replacement.id}/cancellation`);
    expect((await read()).parts[0]).toMatchObject({ installedAtKm: 5000, status: 'OK' });

    await send('post', `products/${tire.id}/stock-movements`, {
      ...{ id: randomUUID(), kind: 'ENTRY', quantity: '6' },
    });
    const again = { ...replacement, id: randomUUID(), unitCost: '450' };
    await log(again);
    expect(await log(again)).toMatchObject({ parts: [{ unitCost: '450.00', costPerKm: '0.036' }] });
    await log({ ...again, odometer: 54_700 }, 409);
    expect(await stock()).toBe('2');
    const movements = await get<object[]>(`products/${tire.id}/stock-movements`);
    expect(movements[0]).toMatchObject({ kind: 'LOSS', quantity: '-4', vehicle: { name: 'Gol' } });
    await send('patch', `${path}/parts/${partId}`, { installedAtKm: 1 }, 409);

    await send('post', `${path}/logs/${again.id}/cancellation`);
    await send('post', `${path}/logs/${again.id}/cancellation`);
    expect(await stock()).toBe('6');
  });

  it('avisa quando a troca está perto e quando já passou', async () => {
    const { part, log } = await driver();
    await part({ ...OIL, installedAtKm: 41_000 });
    const due = await log({ kind: 'READING', odometer: 51_200 });
    expect(due.parts[0]).toMatchObject({ remainingKm: -200, status: 'DUE' });
    const soon = await part({ ...TIRES, installedAtKm: 2000 });
    expect(soon.parts[1]).toMatchObject({ remainingKm: 800, status: 'SOON' });
  });

  it('lança a despesa inteira no Financeiro, se a pessoa quiser', async () => {
    const { log, send, get, path } = await driver();
    const category = await send(
      'post',
      'financial-categories',
      { name: 'Combustível', kind: 'EXPENSE' },
      201,
    );
    const expense = {
      ...{ id: randomUUID(), categoryId: category.id, amount: '250', purchaseDate: today },
      payment: { when: 'LATER', dueDate: today, installments: 1 },
    };
    const refuel = { kind: 'REFUEL', liters: '40', amount: '250', odometer: 50_100, expense };
    await log({ ...refuel, amount: '249' }, 400);
    await log(refuel);
    const logs = await get<object[]>(`${path}/logs`);
    expect(logs).toMatchObject([
      { kind: 'REFUEL', liters: '40', amount: '250.00', expense: { titleId: expense.id } },
      { kind: 'READING', odometer: 50_000, expense: null },
    ]);
    expect(await get('financial-titles')).toMatchObject({
      titles: [{ amount: '250.00', description: 'Abastecimento · Gol' }],
    });
  });

  it('o painel só anda para a frente', async () => {
    const { car, log, send, path } = await driver();
    const { message } = (await log(
      { kind: 'READING', odometer: 50_001, date: daysAgo(1) },
      400,
    )) as unknown as { message: string };
    expect(message).toContain('o painel marcava 50000');
    await log({ kind: 'READING', odometer: 49_000, date: daysAgo(5) });
    await log({ kind: 'READING', odometer: 48_999, date: daysAgo(4) }, 400);
    await log({ kind: 'READING', odometer: 50_010, date: addDays(today, 1) }, 400);
    await log({ kind: 'REFUEL', odometer: 50_010 }, 400);
    await log({ kind: 'REPLACEMENT', odometer: 50_010, partId: randomUUID() }, 404);
    await send('post', `${path}/logs/${randomUUID()}/cancellation`, {}, 404);
    // O primeiro km pode ser desfeito, porque há outro.
    expect(await send('post', `${path}/logs/${car.id}/cancellation`)).toMatchObject({
      odometer: 49_000,
    });
  });

  it('não desfaz o único km anotado', async () => {
    const { car, send, path } = await driver();
    await send('post', `${path}/logs/${car.id}/cancellation`, {}, 409);
  });
});

describe('viagem', () => {
  interface Quote {
    id: string;
    vehicle: { id: string; name: string } | null;
    result: object;
  }

  async function withTrip() {
    const all = await driver();
    const { send, part } = all;
    await part(OIL);
    await part(TIRES);
    const trip = await send(
      'post',
      'products',
      { kind: 'SERVICE', name: 'Viagem', unit: 'KILOMETER', price: '2.50' },
      201,
    );
    const contact = await send('post', 'contacts', { name: 'Ana Fictícia' }, 201);
    const category = await send(
      'post',
      'financial-categories',
      { name: 'Viagens', kind: 'INCOME' },
      201,
    );
    const items = [
      { productId: trip.id, description: 'Viagem', quantity: '100', unitPrice: '2.50' },
    ];
    const quote = {
      ...{ id: randomUUID(), contactId: contact.id, issueDate: today, items },
      validUntil: null,
    };
    const approve = (id: string, saleDate = today) =>
      send<Quote>('post', `quotes/${id}/approval`, {
        ...{ id: randomUUID(), categoryId: category.id, saleDate },
        payment: { when: 'LATER', dueDate: today, installments: 1 },
      });
    return { ...all, trip, quote, approve };
  }

  it('usa o veículo principal e mostra custo, preço e lucro por km e no total', async () => {
    const { send, car, quote } = await withTrip();
    const toll = { description: 'Pedágio', quantity: '1', unitPrice: '20' };
    const { result, vehicle } = await send<Quote>(
      'post',
      'quotes',
      { ...quote, discount: '10', items: [...quote.items, toll] },
      201,
    );
    expect(vehicle).toEqual({ id: car.id, name: 'Gol' });
    expect(result).toEqual({
      ...{ cost: '67.20', profit: '192.80', withoutCost: ['Pedágio'] },
      perKm: { kilometers: '100', price: '2.6', cost: '0.672', profit: '1.928' },
    });
  });

  it('o custo é o do veículo escolhido e não muda depois da venda', async () => {
    const { send, get, vehicle, quote, approve, read, log } = await withTrip();
    const van = await vehicle({ name: 'Kombi', fuels: [{ ...GASOLINE, consumption: '5' }] });
    await send('post', 'quotes', quote, 201);
    const change = { ...quote, vehicleId: van.id };
    const changed = await send<Quote>('put', `quotes/${quote.id}`, change);
    expect(changed).toMatchObject({ vehicle: { id: van.id }, result: { cost: '120.00' } });
    // O app antigo não envia o veículo: continua o de antes.
    const kept = await send<Quote>('put', `quotes/${quote.id}`, { ...quote, notes: 'Oi' });
    expect(kept.vehicle?.id).toBe(van.id);
    const none = await send<Quote>('put', `quotes/${quote.id}`, { ...quote, vehicleId: null });
    expect(none).toMatchObject({ vehicle: null, result: { withoutCost: ['Viagem'] } });
    await send('put', `quotes/${quote.id}`, { ...quote, vehicleId: randomUUID() }, 404);
    await send('put', `quotes/${quote.id}`, change);
    await approve(quote.id);
    await send('patch', `vehicles/${van.id}`, {
      fuels: [{ ...GASOLINE, consumption: '5', fuelPrice: '9' }],
    });
    expect(await get(`quotes/${quote.id}`)).toMatchObject({ result: { cost: '120.00' } });
    expect((await get<Vehicle>(`vehicles/${van.id}`)).odometer).toBe(50_100);
    expect((await read()).odometer).toBe(50_000);

    // O painel já conta a viagem vendida, e o que passar dela rodou sem venda.
    const second = { ...quote, id: randomUUID() };
    await send('post', 'quotes', second, 201);
    await approve(second.id);
    expect(await read()).toMatchObject({ odometer: 50_100, soldKilometers: 100 });
    expect(await log({ kind: 'READING', odometer: 50_130 })).toMatchObject({
      ...{ odometer: 50_130, kilometers: 130, soldKilometers: 100 },
    });
  });

  it('sem viagem, não há veículo', async () => {
    const { send, quote, car } = await withTrip();
    const items = [{ description: 'Frete fechado', quantity: '1', unitPrice: '50' }];
    const data = { ...quote, items, vehicleId: car.id };
    for (const status of [201, 201]) {
      expect(await send<Quote>('post', 'quotes', data, status)).toMatchObject({
        vehicle: null,
        result: { perKm: null },
      });
    }
  });
});
