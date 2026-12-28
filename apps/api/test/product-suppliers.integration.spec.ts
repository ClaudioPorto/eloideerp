import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

/** Leite condensado em latas de 300 ml, com um mercado que vende a caixa e outro que vende a lata. */
async function shop() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const send = async (method: 'post' | 'put' | 'patch', path: string, data: object, status = 200) =>
    (await person.http[method](`${base}/${path}`).send(data).expect(status)).body as {
      id: string;
      [field: string]: unknown;
    };
  const market = await send('post', 'contacts', { name: 'Mercado 1', minOrder: '100' }, 201);
  const shopTwo = await send('post', 'contacts', { name: 'Mercado 2' }, 201);
  const milk = await send(
    'post',
    'products',
    {
      kind: 'PRODUCT',
      forSale: false,
      name: 'Leite condensado',
      content: { quantity: '0.3', unit: 'LITER' },
    },
    201,
  );
  const box = {
    package: { name: 'caixa', quantity: '12' },
    price: '72',
    minQuantity: '2',
    deliveryDays: 3,
  };
  const saveSupplier = (contactId: string, terms: object, status = 200) =>
    send('put', `products/${milk.id}/suppliers/${contactId}`, terms, status);
  const actions = () =>
    test.database.withTenant(tenantId, async (tx) =>
      (await tx.auditEvent.findMany({ orderBy: { occurredAt: 'asc' } })).map(
        ({ action }) => action,
      ),
    );
  return { person, base, send, market, shopTwo, milk, box, saveSupplier, actions };
}

it('guarda como cada fornecedor vende, com o primeiro de principal', async () => {
  const { person, base, market, shopTwo, milk, box, saveSupplier, actions } = await shop();
  expect(milk).toMatchObject({ unit: 'UNIT', content: { quantity: '0.3', unit: 'LITER' } });
  await saveSupplier(market.id, box);
  const both = await saveSupplier(shopTwo.id, { price: '6.5' });
  expect(both.supplier).toEqual({ id: market.id, name: 'Mercado 1' });
  expect(both.suppliers).toEqual([
    { id: market.id, name: 'Mercado 1', ...box, price: '72.00', quality: null },
    {
      ...{ id: shopTwo.id, name: 'Mercado 2', package: null, price: '6.50' },
      ...{ minQuantity: null, deliveryDays: null, quality: null },
    },
  ]);

  // Repetir não muda nada; tirar o principal passa a vez ao outro.
  await saveSupplier(market.id, box);
  const path = `${base}/products/${milk.id}/suppliers/${market.id}`;
  const left = await person.http.delete(path).expect(200);
  expect(left.body.supplier).toEqual({ id: shopTwo.id, name: 'Mercado 2' });
  await person.http.delete(path).expect(200);
  const last = await person.http
    .delete(`${base}/products/${milk.id}/suppliers/${shopTwo.id}`)
    .expect(200);
  expect(last.body).toMatchObject({ supplier: null, suppliers: [] });
  expect((await actions()).filter((action) => action === 'PRODUCT_SUPPLIERS_CHANGED')).toHaveLength(
    4,
  );
});

it('compra uma caixa e dá entrada em unidades', async () => {
  const { send, market, milk, box, saveSupplier } = await shop();
  await saveSupplier(market.id, box);
  const order = {
    id: randomUUID(),
    contactId: market.id,
    freight: '15',
    items: [{ productId: milk.id, quantity: '24', package: box.package, price: box.price }],
  };
  const created = await send('post', 'purchase-orders', order, 201);
  expect(created).toMatchObject({
    freight: '15.00',
    items: [{ quantity: '24', package: { name: 'caixa', quantity: '12' }, price: '72.00' }],
  });
  expect(await send('post', 'purchase-orders', order, 201)).toEqual(created);
  await send('post', 'purchase-orders', { ...order, freight: '16' }, 409);

  // Mudar o cadastro depois não muda o pedido.
  await saveSupplier(market.id, { ...box, price: '80' });
  await send('post', `purchase-orders/${order.id}/receipt`, {
    items: [{ productId: milk.id, quantity: '24' }],
  });
  const product = await send('patch', `products/${milk.id}`, { minStock: '6' });
  expect(product).toMatchObject({ stock: '24', suppliers: [{ price: '80.00' }] });
});

it('recusa embalagem quebrada e conteúdo no que é medido em quilo', async () => {
  const { send, market, milk, box, saveSupplier } = await shop();
  await send(
    'post',
    'purchase-orders',
    {
      id: randomUUID(),
      contactId: market.id,
      items: [{ productId: milk.id, quantity: '13', package: box.package }],
    },
    400,
  );
  const product = { kind: 'PRODUCT', forSale: false, name: 'Óleo' };
  await send(
    'post',
    'products',
    { ...product, unit: 'KILOGRAM', content: { quantity: '1', unit: 'LITER' } },
    400,
  );
  await saveSupplier(market.id, { package: { name: 'caixa', quantity: '0' } }, 400);
  // A caixa de 1,5 litro não é uma e meia de 1 litro: é outro produto.
  await saveSupplier(market.id, { package: { name: 'caixa', quantity: '1.5' } }, 400);
  await saveSupplier(market.id, { deliveryDays: 1.5 }, 400);
  await saveSupplier(randomUUID(), box, 404);
  const service = await send('post', 'products', { kind: 'SERVICE', name: 'Entrega' }, 201);
  await send('put', `products/${service.id}/suppliers/${market.id}`, box, 409);
});

it('compra e gasta gasolina em litros, com três casas', async () => {
  const { send, market } = await shop();
  const fuel = await send(
    'post',
    'products',
    { kind: 'PRODUCT', forSale: false, name: 'Gasolina comum', unit: 'LITER' },
    201,
  );
  const order = {
    id: randomUUID(),
    contactId: market.id,
    items: [{ productId: fuel.id, quantity: '45.123', price: '5.89' }],
  };
  await send('post', 'purchase-orders', order, 201);
  await send('post', `purchase-orders/${order.id}/receipt`, {
    items: [{ productId: fuel.id, quantity: '45.123' }],
  });
  const loss = { id: randomUUID(), kind: 'LOSS', quantity: '10.005' };
  const used = await send('post', `products/${fuel.id}/stock-movements`, loss);
  expect(used).toMatchObject({ unit: 'LITER', stock: '35.118' });
});

it('não muda a unidade de quem já tem embalagem, e em quilo o conteúdo some', async () => {
  const { send, market, milk, box, saveSupplier } = await shop();
  await saveSupplier(market.id, box);
  await send('patch', `products/${milk.id}`, { unit: 'KILOGRAM' }, 409);
  await saveSupplier(market.id, { price: '6' });
  const changed = await send('patch', `products/${milk.id}`, { unit: 'KILOGRAM' });
  expect(changed).toMatchObject({ unit: 'KILOGRAM', content: null, literWeight: null });
  const heavier = await send('patch', `products/${milk.id}`, { literWeight: '1.3' });
  expect(heavier.literWeight).toBe('1.3');
  const back = await send('patch', `products/${milk.id}`, { unit: 'UNIT' });
  expect(back.literWeight).toBeNull();
});

it('a receita que usa parte de uma lata gasta a lata inteira', async () => {
  const { send, milk } = await shop();
  const cake = await send('post', 'products', { kind: 'PRODUCT', name: 'Bolo' }, 201);
  const saved = await send('put', `products/${cake.id}/recipe`, {
    yield: '1',
    items: [{ productId: milk.id, quantity: '0.5' }],
  });
  expect(saved.recipe).toMatchObject({ items: [{ productId: milk.id, quantity: '0.5' }] });
  await send('post', `products/${milk.id}/stock-movements`, {
    ...{ id: randomUUID(), kind: 'ENTRY', quantity: '12' },
  });
  await send('post', `products/${cake.id}/productions`, { id: randomUUID(), quantity: '3' });
  const after = await send('patch', `products/${milk.id}`, { minStock: '6' });
  expect(after.stock).toBe('10');
});

it('guarda o pedido mínimo e o frete do fornecedor', async () => {
  const { send, market } = await shop();
  expect(market).toMatchObject({ minOrder: '100.00', freight: null });
  const changed = await send('patch', `contacts/${market.id}`, { minOrder: null, freight: '12.5' });
  expect(changed).toMatchObject({ minOrder: null, freight: '12.50' });
  await send('patch', `contacts/${market.id}`, { freight: '-1' }, 400);
});

it('guarda a nota de qualidade, que só muda quando é enviada', async () => {
  const { market, box, saveSupplier } = await shop();
  const qualityAfter = async (terms: object) =>
    ((await saveSupplier(market.id, terms)).suppliers as { quality: number | null }[])[0]!.quality;
  expect(await qualityAfter({ ...box, quality: 4 })).toBe(4);
  // O app instalado antes da nota não a envia, e ela não pode sumir.
  expect(await qualityAfter({ ...box, price: '70' })).toBe(4);
  expect(await qualityAfter({ ...box, quality: 2 })).toBe(2);
  expect(await qualityAfter({ ...box, quality: null })).toBeNull();
  for (const quality of [0, 6, 3.5, '5']) await saveSupplier(market.id, { ...box, quality }, 400);
});
