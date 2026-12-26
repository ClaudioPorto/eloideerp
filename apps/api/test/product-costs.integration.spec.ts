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
