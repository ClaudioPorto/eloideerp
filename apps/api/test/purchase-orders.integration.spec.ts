import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Order {
  id: string;
  number: number;
  status: string;
  supplier: { id: string; name: string } | null;
  items: { name: string; quantity: string; receivedQuantity: string | null }[];
  expense: { entryId: string | null; titleId: string | null } | null;
  message: string;
}

/** Empresa com farinha, leite, um fornecedor, um banco e uma categoria de despesa. */
async function shop() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async <T = { id: string }>(path: string, data: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(data).expect(status)).body as T;
  const get = async <T>(path: string) =>
    (await person.http.get(`${base}/${path}`).expect(200)).body as T;
  const supplier = await post('contacts', { name: 'Atacado Fictício' });
  const flour = await post('products', {
    kind: 'PRODUCT',
    forSale: false,
    name: 'Farinha',
    unit: 'KILOGRAM',
  });
  const milk = await post('products', {
    kind: 'PRODUCT',
    forSale: false,
    name: 'Leite',
    unit: 'KILOGRAM',
  });
  const account = await post('financial-accounts', {
    name: 'Banco',
    kind: 'CHECKING',
    openingBalance: '100',
    openingDate: '2025-01-01',
  });
  const category = await post('financial-categories', { name: 'Ingredientes', kind: 'EXPENSE' });
  const order = (data: object = {}, status = 201) =>
    post<Order>(
      'purchase-orders',
      {
        id: randomUUID(),
        contactId: supplier.id,
        items: [
          { productId: flour.id, quantity: '5' },
          { productId: milk.id, quantity: '2.5' },
        ],
        ...data,
      },
      status,
    );
  const receive = (
    id: string,
    [flourQuantity, milkQuantity]: [string, string],
    expense: object | null = null,
    status = 200,
  ) =>
    post<Order>(
      `purchase-orders/${id}/receipt`,
      {
        items: [
          { productId: flour.id, quantity: flourQuantity },
          { productId: milk.id, quantity: milkQuantity },
        ],
        expense,
      },
      status,
    );
  const expense = (payment: object, data: object = {}) => ({
    id: randomUUID(),
    categoryId: category.id,
    amount: '42.50',
    purchaseDate: '2025-02-01',
    payment,
    ...data,
  });
  const actions = () =>
    test.database.withTenant(tenantId, async (tx) =>
      (await tx.auditEvent.findMany({ orderBy: { occurredAt: 'asc' } }))
        .map(({ action }) => action)
        .filter((action) => action.startsWith('PURCHASE')),
    );
  return {
    ...{ person, base, post, get, supplier, flour, milk, account, category },
    ...{ order, receive, expense, actions },
  };
}

const product = (id: string) => `products/${id}`;

it('pede, mostra o que está a caminho e guarda o fornecedor principal de quem não tem', async () => {
  const { person, base, order, get, post, supplier, flour, milk, actions } = await shop();
  const other = await post('contacts', { name: 'Laticínio Fictício' });
  await person.http.patch(`${base}/products/${milk.id}`).send({ supplierId: other.id }).expect(200);
  const id = randomUUID();
  const created = await order({ id });
  expect(created).toMatchObject({
    number: 1,
    status: 'OPEN',
    supplier: { id: supplier.id, name: 'Atacado Fictício' },
    items: [
      { name: 'Farinha', unit: 'KILOGRAM', quantity: '5', receivedQuantity: null },
      { name: 'Leite', unit: 'KILOGRAM', quantity: '2.5', receivedQuantity: null },
    ],
    expense: null,
  });
  expect(await order({ id })).toEqual(created);
  await order({ id, items: [{ productId: flour.id, quantity: '6' }] }, 409);
  expect(await get(product(flour.id))).toMatchObject({
    stock: null,
    onOrder: '5',
    supplier: { id: supplier.id },
  });
  expect(await get(product(milk.id))).toMatchObject({ supplier: { id: other.id } });
  expect(await get('purchase-orders')).toEqual([created]);
  expect(await actions()).toEqual(['PURCHASE_ORDER_CREATED']);
});

it('receber soma o que chegou de fato e registra a despesa uma vez só', async () => {
  const { order, receive, expense, get, flour, milk, account, supplier, actions } = await shop();
  const { id } = await order();
  const paid = expense({ when: 'NOW', accountId: account.id });
  const received = await receive(id, ['4', '0'], paid);
  expect(received).toMatchObject({
    status: 'RECEIVED',
    items: [{ receivedQuantity: '4' }, { receivedQuantity: '0' }],
    expense: { entryId: paid.id, titleId: null },
  });
  expect(await receive(id, ['4', '0'], paid)).toEqual(received);
  await receive(id, ['5', '0'], paid, 409);
  await receive(id, ['4', '0'], null, 409);
  expect(await get(product(flour.id))).toMatchObject({ stock: '4', onOrder: '0' });
  expect(await get(product(milk.id))).toMatchObject({ stock: null, onOrder: '0' });
  expect(await get(`products/${flour.id}/stock-movements`)).toMatchObject([
    { kind: 'ENTRY', quantity: '4', purchaseOrder: { id, number: 1 } },
  ]);
  const { entries } = await get<{ entries: object[] }>('financial-entries?month=2025-02');
  expect(entries).toMatchObject([
    {
      kind: 'EXPENSE',
      amount: '42.50',
      description: 'Pedido de compra 1',
      contact: { id: supplier.id },
    },
  ]);
  expect(await actions()).toEqual(['PURCHASE_ORDER_CREATED', 'PURCHASE_ORDER_RECEIVED']);
});

it('a despesa pode ficar a pagar, parcelada, no cartão ou de fora', async () => {
  const { order, receive, expense, post, get } = await shop();
  const card = await post('credit-cards', { name: 'Cartão', closingDay: 1, dueDay: 10 });
  const receiveNew = async (data: object | null) =>
    (await receive((await order()).id, ['1', '1'], data)).expense;
  const later = expense({ when: 'LATER', dueDate: '2025-03-10', installments: 2 });
  expect(await receiveNew(later)).toEqual({ entryId: null, titleId: later.id });
  const onCard = expense({
    ...{ when: 'LATER', dueDate: '2025-04-10', installments: 1, cardId: card.id },
  });
  expect(await receiveNew(onCard)).toEqual({ entryId: null, titleId: onCard.id });
  expect(await receiveNew(null)).toBeNull();
  const { titles } = await get<{ titles: { amount: string }[] }>('financial-titles');
  expect(titles.map(({ amount }) => amount).sort()).toEqual(['21.25', '21.25', '42.50']);
});

it('se a despesa é recusada, nada muda no estoque', async () => {
  const { order, receive, expense, post, get, account, flour } = await shop();
  const income = await post('financial-categories', { name: 'Vendas', kind: 'INCOME' });
  const { id } = await order();
  const payment = { when: 'NOW', accountId: account.id };
  const wrong = await receive(id, ['5', '2.5'], expense(payment, { categoryId: income.id }), 400);
  expect(wrong.message).toBe('Escolha uma categoria de despesa.');
  await receive(id, ['5', '2.5'], expense({ when: 'NEVER' }), 400);
  expect(await get(product(flour.id))).toMatchObject({ stock: null, onOrder: '5' });
  expect(await get(`purchase-orders/${id}`)).toMatchObject({ status: 'OPEN' });
});

it('dois recebimentos ao mesmo tempo contam uma vez', async () => {
  const { person, base, order, get, flour, milk } = await shop();
  const { id } = await order();
  const results = await Promise.all(
    ['5', '4'].map((quantity) =>
      person.http.post(`${base}/purchase-orders/${id}/receipt`).send({
        items: [
          { productId: flour.id, quantity },
          { productId: milk.id, quantity: '1' },
        ],
      }),
    ),
  );
  expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect(await get(product(milk.id))).toMatchObject({ stock: '1' });
});

it('cancelado deixa de estar a caminho e não pode ser recebido', async () => {
  const { order, receive, post, get, flour, actions } = await shop();
  const { id } = await order({ contactId: null, notes: '  ' });
  const cancel = (id: string, status = 200) =>
    post<Order>(`purchase-orders/${id}/cancellation`, {}, status);
  expect(await cancel(id)).toMatchObject({ status: 'CANCELLED', supplier: null, notes: null });
  await cancel(id);
  await receive(id, ['5', '2.5'], null, 409);
  expect(await get(product(flour.id))).toMatchObject({ onOrder: '0', supplier: null });
  expect(await actions()).toEqual(['PURCHASE_ORDER_CREATED', 'PURCHASE_ORDER_CANCELLED']);
  const second = await order();
  expect(second.number).toBe(2);
  await receive(second.id, ['1', '1']);
  await cancel(second.id, 409);
});

it('recusa pedido inválido', async () => {
  const { person, base, order, receive, post, flour, supplier } = await shop();
  const service = await post('products', { kind: 'SERVICE', name: 'Entrega' });
  const item = { productId: flour.id, quantity: '1' };
  await order({ items: [] }, 400);
  await order({ items: [item, item] }, 400);
  await order({ items: [{ ...item, quantity: '0' }] }, 400);
  await order({ items: [{ productId: service.id, quantity: '1' }] }, 409);
  await order({ items: [{ productId: randomUUID(), quantity: '1' }] }, 404);
  await order({ contactId: randomUUID() }, 404);
  const { id } = await order();
  await receive(id, ['0', '0'], null, 400);
  await post(`purchase-orders/${id}/receipt`, { items: [item] }, 400);
  await person.http.patch(`${base}/contacts/${supplier.id}`).send({ archived: true }).expect(200);
  await order({}, 409);
  // O que já foi pedido continua podendo chegar.
  await receive(id, ['1', '1']);
});
