import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Item {
  id: string;
  name: string;
}
interface Entry {
  id: string;
  amount: string;
  account: Item;
  category: Item;
  contact: Item | null;
  titleId: string | null;
}
interface Title {
  id: string;
  description: string;
  category: Item;
  contact: Item | null;
  settlements: { id: string; account: Item }[];
}

/** Empresa com duas contas, duas categorias de despesa, uma de receita, dois contatos e um cartão. */
async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async <T = Item>(path: string, body: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(body).expect(status)).body as T;
  const get = async <T>(path: string) =>
    (await person.http.get(`${base}/${path}`).expect(200)).body as T;
  const patch = async <T = Item>(path: string, body: object, status = 200) =>
    (await person.http.patch(`${base}/${path}`).send(body).expect(status)).body as T;
  const account = (name: string, openingDate = '2025-01-01') =>
    post('financial-accounts', { name, kind: 'CHECKING', openingBalance: '1000', openingDate });
  const category = (name: string, kind = 'EXPENSE') => post('financial-categories', { name, kind });
  const bank = await account('Banco');
  const cash = await account('Caixa');
  const fuel = await category('Combustível');
  const rent = await category('Aluguel');
  const sales = await category('Vendas', 'INCOME');
  const ana = await post('contacts', { name: 'Ana Fictícia' });
  const bia = await post('contacts', { name: 'Bia Fictícia' });
  const card = await post('credit-cards', { name: 'Azul', closingDay: 25, dueDay: 5 });
  const newEntry = {
    id: randomUUID() as string,
    accountId: bank.id,
    categoryId: fuel.id,
    contactId: ana.id as string | null,
    amount: '100',
    description: 'Gasolina',
    competenceDate: '2025-03-10',
    paymentDate: '2025-03-10',
  };
  const newTitle = (change: object = {}) => ({
    id: randomUUID() as string,
    categoryId: fuel.id,
    contactId: ana.id,
    amount: '90',
    description: 'Pneu',
    competenceDate: '2025-03-10',
    dueDate: '2025-03-20',
    ...change,
  });
  return {
    ...{ person, tenantId, companyId, base, post, get, patch, account },
    ...{ bank, cash, fuel, rent, sales, ana, bia, card, newEntry, newTitle },
    entries: async (month = '2025-03') =>
      (await get<{ entries: Entry[] }>(`financial-entries?month=${month}`)).entries,
    titles: async (month = '2025-03') =>
      (await get<{ titles: Title[] }>(`financial-titles?month=${month}`)).titles,
    closing: async () => {
      const { accounts } = await get<{ accounts: (Item & { closing: string })[] }>(
        'financial-cash-flow?month=2025-03',
      );
      return Object.fromEntries(accounts.map(({ name, closing }) => [name, closing]));
    },
    edits: () => test.database.withTenant(tenantId, (tx) => tx.financialEdit.findMany()),
    actions: () =>
      test.database.withTenant(tenantId, async (tx) =>
        (await tx.auditEvent.findMany())
          .map(({ action }) => action)
          .filter((action) => action.endsWith('_EDITED')),
      ),
  };
}

describe('editar um registro', () => {
  it('troca a conta, a categoria e o cliente, muda os saldos e guarda o que havia antes', async () => {
    const o = await owner();
    await o.post('financial-entries', o.newEntry);
    const path = `financial-entries/${o.newEntry.id}`;
    const change = { accountId: o.cash.id, categoryId: o.rent.id, contactId: o.bia.id };
    const edited = await o.patch<Entry>(path, change);
    expect(edited).toMatchObject({
      id: o.newEntry.id,
      amount: '100.00',
      account: { name: 'Caixa' },
      category: { name: 'Aluguel' },
      contact: { name: 'Bia Fictícia' },
    });
    expect(await o.closing()).toEqual({ Banco: '1000.00', Caixa: '900.00' });
    expect(await o.edits()).toMatchObject([
      { entryId: o.newEntry.id, accountId: o.bank.id, categoryId: o.fuel.id, contactId: o.ana.id },
    ]);
    // Repetir não muda nada.
    await o.patch(path, change);
    expect(await o.edits()).toHaveLength(1);
    expect(await o.actions()).toEqual(['FINANCIAL_ENTRY_EDITED']);
    // O primeiro envio, repetido depois da edição, não é recusado nem duplica.
    expect(await o.post<Entry>('financial-entries', o.newEntry)).toMatchObject({
      account: { name: 'Caixa' },
    });
    await o.post('financial-entries', { ...o.newEntry, amount: '101' }, 409);
    expect(await o.entries()).toHaveLength(1);
    // E o cliente pode ser tirado.
    expect(await o.patch<Entry>(path, { ...change, contactId: null })).toMatchObject({
      contact: null,
    });
  });

  it('recusa o que não vale, sem mudar nada', async () => {
    const o = await owner();
    await o.post('financial-entries', o.newEntry);
    const path = `financial-entries/${o.newEntry.id}`;
    const same = { accountId: o.bank.id, categoryId: o.fuel.id, contactId: o.ana.id };
    const refuse = async (change: object, status: number, message: RegExp) => {
      const body = await o.patch<{ message: string }>(path, { ...same, ...change }, status);
      expect(body.message).toMatch(message);
    };
    await refuse({ categoryId: o.sales.id }, 400, /categoria de despesa/);
    const late = await o.account('Nova', '2025-04-01');
    await refuse({ accountId: late.id }, 400, /anterior ao saldo inicial/);
    await refuse({ accountId: randomUUID() }, 404, /Conta não encontrada/);
    await refuse({ contactId: undefined }, 400, /cliente ou fornecedor/);
    await o.patch(`financial-accounts/${o.cash.id}`, { archived: true });
    await refuse({ accountId: o.cash.id }, 409, /arquivada/);
    // O que já estava no registro pode ter sido arquivado depois.
    await o.patch(`financial-categories/${o.fuel.id}`, { archived: true });
    await o.patch(path, { ...same, contactId: o.bia.id });
    await o.post(`${path}/reversal`, { reason: 'Engano' }, 200);
    await refuse({}, 409, /estornado/);
    expect(await o.edits()).toHaveLength(1);
  });

  it('no pagamento de um valor em aberto, a categoria e o cliente mudam nos dois lugares', async () => {
    const o = await owner();
    const title = o.newTitle();
    await o.post('financial-titles', title);
    const settlement = {
      id: randomUUID(),
      accountId: o.bank.id,
      amount: '40',
      paymentDate: '2025-03-15',
    };
    await o.post(`financial-titles/${title.id}/settlements`, settlement);
    await o.patch(`financial-entries/${settlement.id}`, {
      accountId: o.cash.id,
      categoryId: o.rent.id,
      contactId: o.bia.id,
    });
    const expected = { category: { name: 'Aluguel' }, contact: { name: 'Bia Fictícia' } };
    expect(await o.titles()).toMatchObject([
      { ...expected, settlements: [{ account: { name: 'Caixa' } }] },
    ]);
    expect(await o.entries()).toMatchObject([{ ...expected, account: { name: 'Caixa' } }]);
    await o.post(`financial-titles/${title.id}/settlements`, settlement);
    await o.post('financial-titles', title);
    expect(await o.entries()).toHaveLength(1);
    expect((await o.actions()).sort()).toEqual([
      'FINANCIAL_ENTRY_EDITED',
      'FINANCIAL_TITLE_EDITED',
    ]);
  });

  it('vale para todas as parcelas, menos as canceladas', async () => {
    const o = await owner();
    const plan = { ...o.newTitle(), installments: 3 };
    const parts = await o.post<Title[]>('financial-titles/installments', plan);
    await o.post(`financial-titles/${parts[2]!.id}/cancellation`, { reason: 'Engano' }, 200);
    const change = { categoryId: o.rent.id, contactId: null };
    await o.patch(`financial-titles/${parts[1]!.id}`, change);
    const names = async (month: string) =>
      (await o.titles(month)).map(({ category, contact }) => [category.name, contact?.name]);
    expect(await names('2025-03')).toEqual([['Aluguel', undefined]]);
    expect(await names('2025-04')).toEqual([['Aluguel', undefined]]);
    expect(await names('2025-05')).toEqual([['Combustível', 'Ana Fictícia']]);
    await o.patch(`financial-titles/${parts[2]!.id}`, change, 409);
    expect(await o.post<Title[]>('financial-titles/installments', plan)).toHaveLength(3);
    expect(await o.edits()).toHaveLength(2);
  });

  it('a conta da fatura muda para todas as compras de uma vez', async () => {
    const o = await owner();
    for (const amount of ['60', '40']) {
      await o.post(
        'financial-titles',
        o.newTitle({ amount, cardId: o.card.id, dueDate: '2025-03-05' }),
      );
    }
    const payment = {
      id: randomUUID(),
      dueDate: '2025-03-05',
      accountId: o.bank.id,
      amount: '100',
      paymentDate: '2025-03-05',
    };
    const path = `credit-cards/${o.card.id}/invoice-payments`;
    await o.post(path, payment);
    const [purchase] = await o.entries();
    const own = { accountId: o.bank.id, categoryId: o.rent.id, contactId: null };
    await o.patch(`financial-entries/${purchase!.id}`, own);
    await o.patch(`financial-entries/${purchase!.id}`, { ...own, accountId: o.cash.id }, 409);
    await o.patch(`${path}/${payment.id}`, { accountId: o.cash.id });
    await o.patch(`${path}/${payment.id}`, { accountId: o.cash.id });
    expect((await o.entries()).map(({ account }) => account.name)).toEqual(['Caixa', 'Caixa']);
    expect(await o.closing()).toEqual({ Banco: '1000.00', Caixa: '900.00' });
    await o.post(path, payment);
    expect(await o.edits()).toHaveLength(2);
    await o.post(`${path}/${payment.id}/reversal`, { reason: 'Engano' }, 200);
    await o.patch(`${path}/${payment.id}`, { accountId: o.bank.id }, 409);
  });

  it('duas edições ao mesmo tempo terminam em um estado coerente', async () => {
    const o = await owner();
    const title = o.newTitle();
    await o.post('financial-titles', title);
    await Promise.all(
      [o.rent, o.fuel, o.rent].map(({ id }) =>
        o.patch(`financial-titles/${title.id}`, { categoryId: id, contactId: null }),
      ),
    );
    const settled = {
      id: randomUUID(),
      accountId: o.bank.id,
      amount: '90',
      paymentDate: '2025-03-15',
    };
    await o.post(`financial-titles/${title.id}/settlements`, settled);
    const [saved] = await o.titles();
    expect((await o.entries())[0]?.category).toEqual(saved?.category);
  });

  it('o banco só deixa trocar conta, categoria e cliente, e o histórico não muda', async () => {
    const o = await owner();
    await o.post('financial-entries', o.newEntry);
    await o.patch(`financial-entries/${o.newEntry.id}`, {
      accountId: o.cash.id,
      categoryId: o.fuel.id,
      contactId: null,
    });
    const run = (sql: string) =>
      test.database.withTenant(o.tenantId, (tx) => tx.$executeRawUnsafe(sql));
    for (const sql of [
      'UPDATE financial_entry SET amount = 1',
      "UPDATE financial_entry SET payment_date = '2025-01-02'",
      'UPDATE financial_title SET amount = 1',
      'UPDATE card_invoice_payment SET amount = 1',
      'UPDATE financial_edit SET account_id = NULL',
      'DELETE FROM financial_edit',
    ]) {
      await expect(run(sql)).rejects.toThrow(/permission denied/);
    }
  });
});

describe('cadastrar na hora', () => {
  it.each([
    [
      'financial-accounts',
      { name: 'Poupança', kind: 'SAVINGS', openingBalance: '0', openingDate: '2025-01-01' },
    ],
    ['financial-categories', { name: 'Frete', kind: 'EXPENSE' }],
    ['credit-cards', { name: 'Verde', closingDay: 1, dueDay: 10 }],
  ])('%s: repetir o pedido com o mesmo `id` não duplica', async (path, data) => {
    const o = await owner();
    const id = randomUUID();
    const before = (await o.get<Item[]>(path)).length;
    const saved = await Promise.all([o.post(path, { ...data, id }), o.post(path, { ...data, id })]);
    expect(saved.map((item) => item.id)).toEqual([id, id]);
    expect(await o.get<Item[]>(path)).toHaveLength(before + 1);
    await o.post(path, { ...data, id: randomUUID() }, 409);
    await o.post(path, { ...data, id: 'x' }, 400);
  });
});
