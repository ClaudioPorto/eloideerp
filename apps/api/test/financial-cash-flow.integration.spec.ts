import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Balance {
  opening: string;
  income: string;
  expense: string;
  closing: string;
}
interface CashFlow {
  total: Balance;
  accounts: (Balance & { id: string; name: string })[];
}

async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const post = async (path: string, body: object, status = 201) => {
    const url = `/v1/companies/${companyId}/${path}`;
    return (await person.http.post(url).send(body).expect(status)).body as { id: string };
  };
  const get = async <T>(path: string) =>
    (await person.http.get(`/v1/companies/${companyId}/${path}`).expect(200)).body as T;
  const { id: incomeId } = await post('financial-categories', { name: 'Vendas', kind: 'INCOME' });
  const { id: expenseId } = await post('financial-categories', {
    name: 'Aluguel',
    kind: 'EXPENSE',
  });
  return {
    person,
    companyId,
    tenantId,
    post,
    get,
    incomeId,
    expenseId,
    account: async (name: string, openingBalance: string, openingDate: string) =>
      (await post('financial-accounts', { name, kind: 'CHECKING', openingBalance, openingDate }))
        .id,
    entry: async (accountId: string, categoryId: string, amount: string, paymentDate: string) =>
      (
        await post('financial-entries', {
          id: randomUUID(),
          accountId,
          categoryId,
          amount,
          description: 'Movimento fictício',
          // Bem longe do pagamento: o fluxo de caixa não pode usar esta data.
          competenceDate: '2023-06-15',
          paymentDate,
        })
      ).id,
    flow: (month: string) => get<CashFlow>(`financial-cash-flow?month=${month}`),
  };
}

it('saldo final é o inicial mais entradas menos saídas, e passa para o mês seguinte', async () => {
  const { account, entry, flow, incomeId, expenseId } = await owner();
  const bank = await account('Banco', '100.10', '2025-01-10');
  const cash = await account('Caixa', '-5.00', '2025-01-01');
  await entry(bank, incomeId, '0.20', '2025-01-10');
  await entry(bank, expenseId, '30.05', '2025-01-31');
  await entry(cash, incomeId, '10', '2025-02-01');
  await entry(bank, expenseId, '200', '2025-02-28');

  expect(await flow('2025-01')).toMatchObject({
    total: { opening: '95.10', income: '0.20', expense: '30.05', closing: '65.25' },
    accounts: [
      { id: bank, opening: '100.10', income: '0.20', expense: '30.05', closing: '70.25' },
      { id: cash, opening: '-5.00', income: '0.00', expense: '0.00', closing: '-5.00' },
    ],
  });
  expect(await flow('2025-02')).toMatchObject({
    total: { opening: '65.25', income: '10.00', expense: '200.00', closing: '-124.75' },
    accounts: [
      { opening: '70.25', closing: '-129.75' },
      { opening: '-5.00', closing: '5.00' },
    ],
  });
  expect(await flow('2025-03')).toMatchObject({
    total: { opening: '-124.75', income: '0.00', expense: '0.00', closing: '-124.75' },
  });
});

it('a conta só aparece a partir do mês do saldo inicial e continua depois de arquivada', async () => {
  const { account, entry, flow, incomeId, person, companyId } = await owner();
  const bank = await account('Banco', '50', '2025-02-28');
  await entry(bank, incomeId, '1', '2025-02-28');
  await person.http
    .patch(`/v1/companies/${companyId}/financial-accounts/${bank}`)
    .send({ archived: true })
    .expect(200);
  expect(await flow('2025-01')).toEqual({
    total: { opening: '0.00', income: '0.00', expense: '0.00', closing: '0.00' },
    accounts: [],
  });
  expect((await flow('2025-02')).accounts).toMatchObject([{ opening: '50.00', closing: '51.00' }]);
  expect((await flow('2025-03')).accounts).toMatchObject([{ opening: '51.00', closing: '51.00' }]);
});

it('título em aberto não entra; a baixa entra uma vez, e o estorno a retira', async () => {
  const { account, flow, incomeId, post } = await owner();
  const accountId = await account('Banco', '0', '2025-01-01');
  const { id } = await post('financial-titles', {
    id: randomUUID(),
    categoryId: incomeId,
    amount: '100',
    description: 'Encomenda fictícia',
    competenceDate: '2025-01-05',
    dueDate: '2025-01-20',
  });
  expect((await flow('2025-01')).total.closing).toBe('0.00');
  const settlement = { id: randomUUID(), accountId, amount: '33.33', paymentDate: '2025-01-20' };
  await post(`financial-titles/${id}/settlements`, settlement);
  expect((await flow('2025-01')).total).toMatchObject({ income: '33.33', closing: '33.33' });
  await post(`financial-entries/${settlement.id}/reversal`, { reason: 'Teste' }, 200);
  expect((await flow('2025-01')).total).toMatchObject({ income: '0.00', closing: '0.00' });
  expect((await flow('2025-02')).total.opening).toBe('0.00');
});

it('os saldos conciliam com os lançamentos ao longo de um ano', async () => {
  const { account, entry, flow, get, post, incomeId, expenseId } = await owner();
  const accounts = [
    { id: await account('Banco', '1000.01', '2025-01-01'), cents: 100_001 },
    { id: await account('Caixa', '0.99', '2025-01-01'), cents: 99 },
  ];
  // Valores e datas variados, mas sempre os mesmos, para uma falha poder ser repetida.
  const planned = Array.from({ length: 48 }, (_, index) => ({
    account: accounts[index % 2]!,
    income: index % 3 !== 0,
    cents: (index * 7919) % 50_000 || 1,
    month: `2025-${String((index % 12) + 1).padStart(2, '0')}`,
    day: String(((index * 11) % 28) + 1).padStart(2, '0'),
    reversed: index % 5 === 0,
  }));
  for (const item of planned) {
    const category = item.income ? incomeId : expenseId;
    const amount = (item.cents / 100).toFixed(2);
    const id = await entry(item.account.id, category, amount, `${item.month}-${item.day}`);
    if (item.reversed) await post(`financial-entries/${id}/reversal`, { reason: 'Teste' }, 200);
  }

  const toCents = (value: string) => Math.round(Number(value) * 100);
  for (let number = 1; number <= 12; number++) {
    const month = `2025-${String(number).padStart(2, '0')}`;
    const result = await flow(month);
    for (const tracked of accounts) {
      const view = result.accounts.find(({ id }) => id === tracked.id)!;
      expect(toCents(view.opening), month).toBe(tracked.cents);
      for (const item of planned) {
        if (item.account !== tracked || item.month !== month || item.reversed) continue;
        tracked.cents += item.income ? item.cents : -item.cents;
      }
      expect(toCents(view.closing), month).toBe(tracked.cents);
    }
    // O fluxo e a lista de lançamentos precisam contar a mesma história.
    const { income, expense } = await get<Balance>(`financial-entries?month=${month}`);
    expect(result.total).toMatchObject({ income, expense });
    expect(toCents(result.total.closing)).toBe(accounts[0]!.cents + accounts[1]!.cents);
  }
});

it('recusa mês inválido e quem não tem permissão', async () => {
  const { person, companyId, tenantId } = await owner();
  const path = `/v1/companies/${companyId}/financial-cash-flow`;
  await person.http.get(path).expect(400);
  await person.http.get(path).query({ month: '2025-13' }).expect(400);
  const member = await new Person(test).join();
  await member.ownTenant('MEMBER', tenantId);
  await member.http.get(path).query({ month: '2025-01' }).expect(403);
});

it('mês a mês, traz os mesmos totais de cada mês', async () => {
  const { account, entry, flow, get, post, incomeId, expenseId } = await owner();
  const bank = await account('Banco', '100.10', '2025-01-10');
  await account('Caixa', '-5.00', '2025-03-05');
  await entry(bank, incomeId, '0.20', '2025-01-10');
  await entry(bank, expenseId, '30', '2025-03-31');
  const wrong = await entry(bank, expenseId, '999', '2025-02-01');
  await post(`financial-entries/${wrong}/reversal`, { reason: 'Valor errado' }, 200);
  const months = await get<(Balance & { month: string })[]>(
    'financial-cash-flow/months?from=2024-12&to=2025-04',
  );
  expect(months.map(({ month, closing }) => [month, closing])).toEqual([
    ['2024-12', '0.00'],
    ['2025-01', '100.30'],
    ['2025-02', '100.30'],
    ['2025-03', '65.30'],
    ['2025-04', '65.30'],
  ]);
  for (const { month, ...total } of months) expect((await flow(month)).total).toEqual(total);
});
