import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Result {
  income: string;
  expense: string;
  result: string;
  categories: {
    id: string;
    name: string;
    kind: string;
    parentId: string | null;
    amount: string;
    total: string;
  }[];
  adjustments: { type: string; kind: string; amount: string }[];
}

const EMPTY: Result = {
  income: '0.00',
  expense: '0.00',
  result: '0.00',
  categories: [],
  adjustments: [],
};

/** Tudo é pago em março; as datas de competência ficam em janeiro ou fevereiro. */
async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async (path: string, body: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(body).expect(status)).body as { id: string };
  const category = async (name: string, kind: string, parentId: string | null = null) =>
    (await post('financial-categories', { name, kind, parentId })).id;
  const { id: accountId } = await post('financial-accounts', {
    name: 'Banco',
    kind: 'CHECKING',
    openingBalance: '500',
    openingDate: '2025-01-01',
  });
  const sales = await category('Vendas', 'INCOME');
  const services = await category('Serviços', 'INCOME');
  const rent = await category('Aluguel', 'EXPENSE');
  return {
    person,
    companyId,
    tenantId,
    sales,
    services,
    rent,
    category,
    entry: async (categoryId: string, amount: string, competenceDate: string) =>
      (
        await post('financial-entries', {
          id: randomUUID(),
          accountId,
          categoryId,
          amount,
          description: 'Movimento fictício',
          competenceDate,
          paymentDate: '2025-03-10',
        })
      ).id,
    title: async (categoryId: string, amount: string, competenceDate: string) =>
      (
        await post('financial-titles', {
          id: randomUUID(),
          categoryId,
          amount,
          description: 'Encomenda fictícia',
          competenceDate,
          dueDate: '2025-03-10',
        })
      ).id,
    settle: async (titleId: string, amount: string, adjustment: object = {}) => {
      const id = randomUUID();
      const body = { id, accountId, amount, paymentDate: '2025-03-10', ...adjustment };
      await post(`financial-titles/${titleId}/settlements`, body);
      return id;
    },
    reverse: (id: string) =>
      post(`financial-entries/${id}/reversal`, { reason: 'Valor errado' }, 200),
    cancel: (id: string) =>
      post(`financial-titles/${id}/cancellation`, { reason: 'Desistência' }, 200),
    result: async (month: string) =>
      (await person.http.get(`${base}/financial-result`).query({ month }).expect(200))
        .body as Result,
  };
}

it('soma por categoria no mês da venda ou da compra, e não no do pagamento', async () => {
  const { sales, services, rent, entry, result } = await owner();
  await entry(sales, '0.10', '2025-01-01');
  await entry(sales, '0.20', '2025-01-31');
  await entry(services, '50', '2025-01-15');
  await entry(rent, '80.40', '2025-01-05');
  await entry(sales, '7', '2025-02-01');
  expect(await result('2025-01')).toEqual({
    income: '50.30',
    expense: '80.40',
    result: '-30.10',
    categories: [
      {
        id: rent,
        name: 'Aluguel',
        kind: 'EXPENSE',
        parentId: null,
        amount: '80.40',
        total: '80.40',
      },
      {
        id: services,
        name: 'Serviços',
        kind: 'INCOME',
        parentId: null,
        amount: '50.00',
        total: '50.00',
      },
      { id: sales, name: 'Vendas', kind: 'INCOME', parentId: null, amount: '0.30', total: '0.30' },
    ],
    adjustments: [],
  });
  expect(await result('2025-02')).toMatchObject({ income: '7.00', result: '7.00' });
  // Nem o pagamento nem o saldo inicial da conta são receita.
  expect(await result('2025-03')).toEqual(EMPTY);
});

it('soma as subcategorias na categoria pai, em todos os níveis, sem contar duas vezes', async () => {
  const { rent, category, entry, title, result } = await owner();
  const care = await category('Manutenção', 'EXPENSE');
  const oil = await category('Troca de óleo', 'EXPENSE', care);
  const filter = await category('Filtro', 'EXPENSE', oil);
  await category('Rodízio de pneus', 'EXPENSE', care);
  await entry(care, '10', '2025-01-05');
  await entry(filter, '0.10', '2025-01-06');
  await title(filter, '0.20', '2025-01-07');
  await entry(rent, '5', '2025-01-08');
  const line = (name: string, parentId: string | null, amount: string, total: string) => ({
    name,
    parentId,
    amount,
    total,
  });
  expect(await result('2025-01')).toMatchObject({
    expense: '15.30',
    categories: [
      line('Aluguel', null, '5.00', '5.00'),
      line('Filtro', oil, '0.30', '0.30'),
      line('Manutenção', null, '10.00', '10.30'),
      line('Troca de óleo', care, '0.00', '0.30'),
    ],
  });
});

it('o título conta uma vez, pelo valor inteiro, esteja em aberto, pago em parte ou liquidado', async () => {
  const { sales, title, entry, settle, reverse, result } = await owner();
  const id = await title(sales, '100.10', '2025-01-20');
  await entry(sales, '5', '2025-01-20');
  const january = { income: '105.10', result: '105.10', categories: [{ amount: '105.10' }] };
  expect(await result('2025-01')).toMatchObject(january);
  await settle(id, '40');
  expect(await result('2025-01')).toMatchObject(january);
  const last = await settle(id, '60.10');
  expect(await result('2025-01')).toMatchObject(january);
  // Estornar o pagamento reabre o valor, mas a venda continua existindo.
  await reverse(last);
  expect(await result('2025-01')).toMatchObject(january);
  expect(await result('2025-03')).toEqual(EMPTY);
});

it('juros, multas e descontos contam no mês do pagamento, sem mudar o da venda', async () => {
  const { sales, rent, title, settle, reverse, result } = await owner();
  const [sale, bill] = [
    await title(sales, '100', '2025-01-20'),
    await title(rent, '80', '2025-01-20'),
  ];
  const received = await settle(sale, '101', { lateFee: '3', discount: '2' });
  const paid = await settle(bill, '80.50', { lateFee: '1.50', discount: '1' });
  expect(await result('2025-01')).toMatchObject({
    income: '100.00',
    expense: '80.00',
    adjustments: [],
  });
  const march = await result('2025-03');
  // Receita: 3,00 de juros recebidos e 1,00 de desconto obtido. O contrário é despesa.
  expect(march).toMatchObject({
    income: '4.00',
    expense: '3.50',
    result: '0.50',
    categories: [],
  });
  expect(march.adjustments).toHaveLength(4);
  expect(march.adjustments).toEqual(
    expect.arrayContaining([
      { type: 'LATE_FEE', kind: 'INCOME', amount: '3.00' },
      { type: 'DISCOUNT', kind: 'EXPENSE', amount: '2.00' },
      { type: 'LATE_FEE', kind: 'EXPENSE', amount: '1.50' },
      { type: 'DISCOUNT', kind: 'INCOME', amount: '1.00' },
    ]),
  );
  await reverse(received);
  await reverse(paid);
  expect(await result('2025-03')).toEqual(EMPTY);
});

it('lançamento estornado e título cancelado não contam', async () => {
  const { sales, rent, entry, title, reverse, cancel, result } = await owner();
  await reverse(await entry(sales, '10', '2025-01-10'));
  await cancel(await title(rent, '20', '2025-01-10'));
  expect(await result('2025-01')).toEqual(EMPTY);
});

it('categoria arquivada continua no resultado', async () => {
  const { sales, entry, result, person, companyId } = await owner();
  await entry(sales, '10', '2025-01-10');
  await person.http
    .patch(`/v1/companies/${companyId}/financial-categories/${sales}`)
    .send({ archived: true })
    .expect(200);
  expect(await result('2025-01')).toMatchObject({ income: '10.00' });
});

it('soma um período e separa por mês, com os mesmos totais de cada mês', async () => {
  const { sales, rent, entry, title, settle, reverse, result, person, companyId } = await owner();
  await entry(sales, '0.10', '2024-12-31');
  await entry(sales, '0.20', '2025-01-31');
  await entry(sales, '7', '2025-04-01');
  await reverse(await entry(sales, '90', '2025-01-10'));
  await settle(await title(rent, '50', '2025-02-10'), '51.50', { lateFee: '1.50' });
  const get = async (path: string, query: object) =>
    (
      await person.http
        .get(`/v1/companies/${companyId}/financial-result/${path}`)
        .query(query)
        .expect(200)
    ).body as unknown;
  const period = { from: '2024-12', to: '2025-03' };
  const months = await get('months', period);
  expect(months).toEqual([
    { month: '2024-12', income: '0.10', expense: '0.00', result: '0.10' },
    { month: '2025-01', income: '0.20', expense: '0.00', result: '0.20' },
    { month: '2025-02', income: '0.00', expense: '50.00', result: '-50.00' },
    { month: '2025-03', income: '0.00', expense: '1.50', result: '-1.50' },
  ]);
  for (const { month, ...totals } of months as { month: string }[]) {
    expect(await result(month)).toMatchObject(totals);
  }
  expect(await get('period', period)).toMatchObject({
    income: '0.30',
    expense: '51.50',
    result: '-51.20',
    categories: [
      { name: 'Aluguel', total: '50.00' },
      { name: 'Vendas', total: '0.30' },
    ],
    adjustments: [{ type: 'LATE_FEE', kind: 'EXPENSE', amount: '1.50' }],
  });
});

it('recusa período inválido', async () => {
  const { person, companyId } = await owner();
  for (const path of [
    'financial-result/period',
    'financial-result/months',
    'financial-cash-flow/months',
  ]) {
    for (const query of [
      {},
      { from: '2025-01' },
      { from: '2025-02', to: '2025-01' },
      { from: '2023-01', to: '2025-01' },
    ]) {
      await person.http.get(`/v1/companies/${companyId}/${path}`).query(query).expect(400);
    }
  }
});

it('recusa mês inválido e quem não tem permissão', async () => {
  const { person, companyId, tenantId } = await owner();
  const path = `/v1/companies/${companyId}/financial-result`;
  await person.http.get(path).expect(400);
  await person.http.get(path).query({ month: '2025-13' }).expect(400);
  const member = await new Person(test).join();
  await member.ownTenant('MEMBER', tenantId);
  await member.http.get(path).query({ month: '2025-01' }).expect(403);
});
