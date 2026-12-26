import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

it('usa o custo informado, o do fornecedor principal ou o da ficha técnica', async () => {
  const person = await new Person(test).join();
  const { companyId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const send = async (
    method: 'post' | 'patch' | 'put',
    path: string,
    data: object,
    status = 200,
  ): Promise<{ id: string }> =>
    (await person.http[method](`${base}/${path}`).send(data).expect(status)).body as {
      id: string;
    };
  const get = async (id: string): Promise<unknown> =>
    (await person.http.get(`${base}/products/${id}`).expect(200)).body;
  const product = (name: string, data: object = {}) =>
    send('post', 'products', { kind: 'PRODUCT', name, ...data }, 201);

  const egg = await product('Ovo', { cost: '0.50' });
  expect(egg).toMatchObject({ cost: '0.50', costing: { unit: '0.5', items: [] } });

  const supplier = await send('post', 'contacts', { name: 'Atacado Fictício' }, 201);
  const { id } = await product('Farinha', { unit: 'KILOGRAM' });
  expect(await get(id)).toMatchObject({ cost: null, costing: { unit: null } });
  await send('put', `products/${id}/suppliers/${supplier.id}`, {
    package: { name: 'saco', quantity: '25' },
    price: '90',
  });
  expect(await get(id)).toMatchObject({ cost: null, costing: { unit: '3.6' } });
  expect(await send('patch', `products/${id}`, { cost: '4' })).toMatchObject({
    cost: '4.00',
    costing: { unit: '4' },
  });

  const cake = await product('Bolo');
  const recipe = {
    yield: '2',
    items: [
      { productId: id, quantity: '0.5' },
      { productId: egg.id, quantity: '6' },
    ],
  };
  expect(await send('put', `products/${cake.id}/recipe`, recipe)).toMatchObject({
    costing: {
      unit: '2.5',
      items: [
        { productId: id, cost: '1' },
        { productId: egg.id, cost: '1.5' },
      ],
    },
  });
  await send('patch', `products/${egg.id}`, { cost: '-1' }, 400);
});

it('sem controlar o estoque, o produto tem custo e compra, mas não saldo', async () => {
  const person = await new Person(test).join();
  const { companyId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async (path: string, data: object, status = 201): Promise<{ id: string }> =>
    (await person.http.post(`${base}/${path}`).send(data).expect(status)).body as { id: string };
  const { id } = await post('products', {
    ...{ kind: 'PRODUCT', forSale: false, name: 'Gasolina', unit: 'LITER', cost: '6' },
  });
  const read = async (): Promise<unknown> =>
    (await person.http.get(`${base}/products/${id}`).expect(200)).body;
  const track = (tracksStock: boolean) =>
    person.http.patch(`${base}/products/${id}`).send({ tracksStock }).expect(200);
  const entry = () => ({ id: randomUUID(), kind: 'ENTRY', quantity: '10' });
  await post(`products/${id}/stock-movements`, entry(), 200);
  expect(await read()).toMatchObject({ tracksStock: true, stock: '10' });

  await track(false);
  const free = { tracksStock: false, stock: null, forecast: null, costing: { unit: '6' } };
  expect(await read()).toMatchObject(free);
  await post(`products/${id}/stock-movements`, entry(), 409);
  // A compra e a venda seguem, sem mexer no saldo.
  const items = [{ productId: id, quantity: '40' }];
  const order = await post('purchase-orders', { id: randomUUID(), items });
  await post(`purchase-orders/${order.id}/receipt`, { items }, 200);
  const trip = await post('products', { kind: 'PRODUCT', name: 'Entrega' });
  await person.http
    .put(`${base}/products/${trip.id}/recipe`)
    .send({ yield: '1', items: [{ productId: id, quantity: '2' }] })
    .expect(200);
  await post(`products/${trip.id}/productions`, { id: randomUUID(), quantity: '1' }, 200);
  expect(await read()).toMatchObject(free);

  await track(true);
  expect(await read()).toMatchObject({ stock: '10' });
});
