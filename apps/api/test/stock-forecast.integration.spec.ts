import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { addDays, todayInBrazil } from '../src/shared/time/civil-date.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Product {
  id: string;
  forecast: { daily: string; historyDays: number; isInitial: boolean; deliveryDays: number } | null;
}

const today = todayInBrazil();

async function shop() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async (path: string, data: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(data).expect(status)).body as Product;
  const customer = await post('contacts', { name: 'Ana Fictícia' });
  const category = await post('financial-categories', { name: 'Vendas', kind: 'INCOME' });
  return {
    ...{ person, tenantId, companyId, base, post },
    product: (name: string, data: object = {}): Promise<Product> =>
      post('products', { kind: 'PRODUCT', name, unit: 'KILOGRAM', ...data }),
    recipe: (id: string, productId: string, quantity: string) =>
      person.http
        .put(`${base}/products/${id}/recipe`)
        .send({ yield: '1', items: [{ productId, quantity }] })
        .expect(200),
    move: (id: string, kind: string, quantity: string) =>
      post(`products/${id}/stock-movements`, { id: randomUUID(), kind, quantity }, 200),
    forecast: async (id: string) =>
      ((await person.http.get(`${base}/products/${id}`).expect(200)).body as Product).forecast,
    /** Orçamento aprovado `daysAgo` dias atrás. */
    sell: async (productId: string, quantity: string, daysAgo: number) => {
      const saleDate = addDays(today, -daysAgo);
      const quote = await post('quotes', {
        id: randomUUID(),
        contactId: customer.id,
        issueDate: saleDate,
        items: [{ productId, description: 'Item', quantity, unitPrice: '10.00' }],
      });
      const payment = { when: 'LATER', dueDate: addDays(saleDate, 30), installments: 1 };
      const sale = { id: randomUUID(), categoryId: category.id, saleDate, payment };
      await post(`quotes/${quote.id}/approval`, sale, 200);
    },
  };
}

it('sem vendas nem uso, não há previsão; entrada, perda e contagem não são uso', async () => {
  const { product, move, forecast } = await shop();
  const { id } = await product('Farinha');
  await move(id, 'ENTRY', '10');
  await move(id, 'LOSS', '2');
  await move(id, 'COUNT', '5');
  expect(await forecast(id)).toBeNull();
});

it('soma as vendas por dia, com o prazo do fornecedor principal', async () => {
  const { person, base, post, product, move, sell, forecast } = await shop();
  const supplier = await post('contacts', { name: 'Atacado Fictício' });
  const { id } = await product('Refrigerante', { unit: 'UNIT', supplierId: supplier.id });
  await move(id, 'ENTRY', '100');
  await sell(id, '12', 9);
  await sell(id, '8', 9);
  await sell(id, '5', 4);
  // Duas saídas ainda não são um hábito.
  expect(await forecast(id)).toBeNull();
  await sell(id, '15', 0);
  expect(await forecast(id)).toMatchObject({
    daily: '4',
    historyDays: 10,
    isInitial: true,
    deliveryDays: 7,
  });
  await person.http
    .put(`${base}/products/${id}/suppliers/${supplier.id}`)
    .send({ deliveryDays: 2 })
    .expect(200);
  expect(await forecast(id)).toMatchObject({ deliveryDays: 2 });
});

it('conta o insumo pela ficha e o produto pelo que foi vendido, mesmo feito na hora', async () => {
  const { product, recipe, move, sell, forecast } = await shop();
  const [flour, cake] = [await product('Farinha'), await product('Bolo')];
  await recipe(cake.id, flour.id, '0.5');
  await move(flour.id, 'ENTRY', '50');
  await move(cake.id, 'ENTRY', '4');
  // Quatro bolos prontos e dez feitos na hora.
  await sell(cake.id, '12', 2);
  await sell(cake.id, '1', 1);
  await sell(cake.id, '1', 0);
  expect(await forecast(cake.id)).toMatchObject({ daily: '2', deliveryDays: 1 });
  expect(await forecast(flour.id)).toMatchObject({ daily: '0.714286' });
});

it('conta o que a produção gasta, sem a que foi desfeita', async () => {
  const { post, product, recipe, move, sell, forecast } = await shop();
  const [flour, cake] = [await product('Farinha'), await product('Bolo')];
  await recipe(cake.id, flour.id, '0.5');
  await move(flour.id, 'ENTRY', '50');
  await sell(flour.id, '1', 2);
  await sell(flour.id, '1', 1);
  const production = randomUUID();
  await post(`products/${cake.id}/productions`, { id: production, quantity: '10' }, 200);
  expect(await forecast(flour.id)).toMatchObject({ daily: '1' });
  expect(await forecast(cake.id)).toBeNull();
  await post(`products/${cake.id}/productions/${production}/reversal`, {}, 200);
  expect(await forecast(flour.id)).toBeNull();
});

it('o que não sai há mais de 90 dias não tem previsão, e o antigo não entra na média', async () => {
  const { product, move, sell, forecast } = await shop();
  const [old, current] = [await product('Panetone'), await product('Pão')];
  await move(old.id, 'ENTRY', '10');
  await move(current.id, 'ENTRY', '10');
  for (const days of [92, 91, 90]) await sell(old.id, '5', days);
  await sell(current.id, '900', 90);
  for (const days of [89, 30, 1]) await sell(current.id, '30', days);
  expect(await forecast(old.id)).toBeNull();
  expect(await forecast(current.id)).toMatchObject({
    daily: '1',
    historyDays: 90,
    isInitial: false,
  });
});

it('um serviço não tem estoque para prever', async () => {
  const { product, sell, forecast } = await shop();
  const { id } = await product('Entrega', { kind: 'SERVICE', unit: 'UNIT' });
  for (const days of [2, 1, 0]) await sell(id, '3', days);
  expect(await forecast(id)).toBeNull();
});
