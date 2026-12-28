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

interface Product {
  id: string;
  unit: string;
  stock: string | null;
  recipe: { yield: string; items: { productId: string; quantity: string }[] } | null;
}

/** Confeitaria com um bolo, um recheio e três ingredientes, todos em quilo. */
async function bakery() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}/products`;
  const product = async (name: string, data: object = {}) =>
    (
      await person.http
        .post(base)
        .send({ kind: 'PRODUCT', forSale: false, name, unit: 'KILOGRAM', ...data })
        .expect(201)
    ).body as Product;
  const [cake, filling, flour, sugar, milk] = [
    await product('Bolo', { kind: 'PRODUCT', price: '89.90' }),
    await product('Recheio'),
    await product('Farinha'),
    await product('Açúcar'),
    await product('Leite', { unit: 'KILOGRAM' }),
  ];
  const change = async (id: string, data: object, status = 200) =>
    (await person.http.patch(`${base}/${id}`).send(data).expect(status)).body as Product;
  const recipe = async (id: string, items: [Product, string][], status = 200, makes = '2') =>
    (
      await person.http
        .put(`${base}/${id}/recipe`)
        .send({
          yield: makes,
          items: items.map(([{ id: productId }, quantity]) => ({ productId, quantity })),
        })
        .expect(status)
    ).body as Product & { message: string };
  const move = async (id: string, kind: string, quantity: string, status = 200, data = {}) =>
    (
      await person.http
        .post(`${base}/${id}/stock-movements`)
        .send({ id: randomUUID(), kind, quantity, ...data })
        .expect(status)
    ).body as Product;
  const get = async <T = Product>(path: string) =>
    (await person.http.get(`${base}/${path}`).expect(200)).body as T;
  const actions = () =>
    test.database.withTenant(tenantId, async (tx) =>
      (await tx.auditEvent.findMany({ orderBy: { occurredAt: 'asc' } }))
        .map(({ action }) => action)
        .filter((action) => /RECIPE|STOCK|PRODUCTION/.test(action)),
    );
  return {
    ...{ person, tenantId, companyId, base, product, change, recipe, move, get, actions },
    ...{ cake, filling, flour, sugar, milk },
  };
}

describe('ficha técnica', () => {
  it('aceita um item que tem a própria receita, na ordem informada', async () => {
    const { cake, filling, flour, sugar, milk, recipe, get, actions } = await bakery();
    expect(cake).toMatchObject({ unit: 'KILOGRAM', recipe: null, stock: null });
    await recipe(filling.id, [
      [milk, '0.5'],
      [sugar, '0.250'],
    ]);
    const saved = await recipe(cake.id, [
      [flour, '1'],
      [sugar, '0.6'],
      [filling, '0.4'],
    ]);
    expect(saved.recipe).toEqual({
      yield: '2',
      items: [
        { productId: flour.id, quantity: '1' },
        { productId: sugar.id, quantity: '0.6' },
        { productId: filling.id, quantity: '0.4' },
      ],
    });
    expect(await get(cake.id)).toEqual({ ...saved });
    // Repetir não muda nada.
    await recipe(filling.id, [
      [milk, '0.5'],
      [sugar, '0.25'],
    ]);
    expect(await actions()).toEqual(['PRODUCT_RECIPE_CHANGED', 'PRODUCT_RECIPE_CHANGED']);
  });

  it('nenhum produto entra na receita dele mesmo, nem por dentro de outro', async () => {
    const { cake, filling, sugar, recipe, get } = await bakery();
    expect((await recipe(cake.id, [[cake, '1']], 400)).message).toContain('dele mesmo');
    await recipe(cake.id, [[filling, '1']]);
    expect((await recipe(filling.id, [[cake, '1']], 400)).message).toContain('“Bolo” já leva');
    await recipe(filling.id, [[sugar, '1']]);
    await recipe(sugar.id, [[cake, '1']], 400);
    expect((await get(sugar.id)).recipe).toBeNull();
  });

  it('duas receitas gravadas juntas não formam um ciclo', async () => {
    const { person, base, cake, filling } = await bakery();
    const save = (id: string, productId: string) =>
      person.http
        .put(`${base}/${id}/recipe`)
        .send({ yield: '1', items: [{ productId, quantity: '1' }] });
    const answers = await Promise.all([save(cake.id, filling.id), save(filling.id, cake.id)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 400]);
  });

  it('um serviço tem ficha técnica e entra na de outro, sem ter estoque', async () => {
    const { person, base, flour, sugar, product, recipe, move, get } = await bakery();
    const delivery = await product('Entrega', { kind: 'SERVICE', unit: 'UNIT' });
    const party = await product('Festa', { kind: 'SERVICE', unit: 'UNIT', forSale: true });
    await recipe(delivery.id, [[flour, '1']], 200, '1');
    const saved = await recipe(
      party.id,
      [
        [delivery, '1'],
        [sugar, '2'],
      ],
      200,
      '1',
    );
    // Entrar em uma ficha não muda se o item é vendido.
    expect(saved).toMatchObject({ kind: 'SERVICE', forSale: true, stock: null });
    expect(await get(delivery.id)).toMatchObject({ forSale: false });
    await move(party.id, 'ENTRY', '1', 409);
    await person.http
      .post(`${base}/${party.id}/productions`)
      .send({ id: randomUUID(), quantity: '1' })
      .expect(409);
  });

  it('recusa arquivado, repetido e quantidade inválida', async () => {
    const { cake, flour, sugar, recipe, change } = await bakery();
    await recipe(cake.id, [], 400);
    await recipe(cake.id, [[flour, '0']], 400);
    await recipe(cake.id, [[flour, '1']], 400, '0');
    await recipe(
      cake.id,
      [
        [flour, '1'],
        [flour, '2'],
      ],
      400,
    );
    await recipe(cake.id, [[{ ...flour, id: randomUUID() }, '1']], 404);
    await change(flour.id, { archived: true });
    await recipe(cake.id, [[flour, '1']], 409);
    // O que já estava na receita continua, mesmo arquivado depois.
    await recipe(cake.id, [[sugar, '1']]);
    await change(sugar.id, { archived: true });
    await recipe(cake.id, [[sugar, '2']]);
  });

  it('apaga a receita sem apagar o produto', async () => {
    const { person, base, cake, flour, recipe, get, actions } = await bakery();
    await recipe(cake.id, [[flour, '1']]);
    for (let time = 0; time < 2; time++) {
      const { body } = await person.http.delete(`${base}/${cake.id}/recipe`).expect(200);
      expect(body.recipe).toBeNull();
    }
    expect((await get(cake.id)).recipe).toBeNull();
    expect(await actions()).toEqual(['PRODUCT_RECIPE_CHANGED', 'PRODUCT_RECIPE_REMOVED']);
  });
});

describe('estoque', () => {
  it('soma entradas, tira perdas e se ajusta à contagem', async () => {
    const { flour, move, get, actions } = await bakery();
    expect((await move(flour.id, 'ENTRY', '5')).stock).toBe('5');
    expect((await move(flour.id, 'LOSS', '0.25', 200, { note: 'Caiu' })).stock).toBe('4.75');
    expect((await move(flour.id, 'COUNT', '4.5')).stock).toBe('4.5');
    expect((await move(flour.id, 'COUNT', '0')).stock).toBe('0');
    const history = await get<object[]>(`${flour.id}/stock-movements`);
    expect(history).toMatchObject([
      { kind: 'COUNT', quantity: '-4.5', counted: '0' },
      { kind: 'COUNT', quantity: '-0.25', counted: '4.5' },
      { kind: 'LOSS', quantity: '-0.25', counted: null, note: 'Caiu' },
      { kind: 'ENTRY', quantity: '5', counted: null, note: null },
    ]);
    expect(await actions()).toEqual(Array(4).fill('STOCK_MOVED'));
  });

  it('o resumo do mês junta todos os produtos e não traz os de outro mês', async () => {
    const { flour, move, person, companyId } = await bakery();
    const path = `/v1/companies/${companyId}/stock-movements`;
    const month = todayInBrazil().slice(0, 7);
    const before = (await person.http.get(path).query({ month }).expect(200)).body as {
      count: number;
    };
    await move(flour.id, 'ENTRY', '5');
    await move(flour.id, 'LOSS', '0.25');
    const { body } = await person.http.get(path).query({ month }).expect(200);
    expect(body).toMatchObject({
      count: before.count + 2,
      latest: [
        { kind: 'LOSS', quantity: '-0.25', product: { id: flour.id, name: 'Farinha' } },
        { kind: 'ENTRY', quantity: '5' },
      ],
    });
    const other = await person.http.get(path).query({ month: '2025-01' }).expect(200);
    expect(other.body).toEqual({ count: 0, latest: [] });
    await person.http.get(path).expect(400);
  });

  it('repetir o pedido não conta duas vezes, nem com pedidos juntos', async () => {
    const { flour, move, get } = await bakery();
    const id = randomUUID();
    await Promise.all([1, 2, 3].map(() => move(flour.id, 'ENTRY', '2', 200, { id })));
    expect((await get(flour.id)).stock).toBe('2');
    await move(flour.id, 'ENTRY', '3', 409, { id });
    // Contagens ao mesmo tempo que entradas nunca partem de um saldo velho.
    await Promise.all([
      move(flour.id, 'COUNT', '10'),
      move(flour.id, 'COUNT', '10'),
      move(flour.id, 'COUNT', '10'),
    ]);
    expect((await get(flour.id)).stock).toBe('10');
  });

  it('recusa serviço e quantidade inválida', async () => {
    const { flour, move, product } = await bakery();
    const delivery = await product('Entrega', { kind: 'SERVICE' });
    await move(delivery.id, 'ENTRY', '1', 409);
    await move(flour.id, 'ENTRY', '0', 400);
    await move(flour.id, 'LOSS', '-1', 400);
    await move(flour.id, 'COUNT', '1.2345', 400);
    await move(flour.id, 'SALE', '1', 400);
    await move(flour.id, 'ENTRY', '1', 400, { note: 'a'.repeat(141) });
  });

  it('a unidade não muda depois de usada, e o que tem estoque não vira serviço', async () => {
    const { cake, flour, sugar, milk, change, move, recipe } = await bakery();
    await change(milk.id, { unit: 'KILOGRAM' });
    await move(flour.id, 'ENTRY', '1');
    await recipe(cake.id, [[sugar, '1']]);
    for (const { id } of [flour, sugar, cake]) {
      await change(id, { unit: 'UNIT' }, 409);
      await change(id, { unit: 'KILOGRAM', kind: 'PRODUCT' });
    }
    await change(flour.id, { kind: 'SERVICE' }, 409);
    await change(cake.id, { kind: 'SERVICE' });
  });

  it('o banco recusa mudar ou apagar um movimento', async () => {
    const { flour, move, tenantId } = await bakery();
    await move(flour.id, 'ENTRY', '1');
    for (const sql of ['DELETE FROM stock_movement', 'UPDATE stock_movement SET quantity = 9']) {
      await expect(
        test.database.withTenant(tenantId, (tx) => tx.$executeRawUnsafe(sql)),
      ).rejects.toThrow(/permission/);
    }
  });
});

/** Dois quilos de bolo levam 1 de farinha e 0,4 de recheio, que leva meio litro de leite. */
async function withRecipes() {
  const me = await bakery();
  const { cake, filling, flour, sugar, milk, recipe, move, get, person, base } = me;
  await recipe(filling.id, [[milk, '0.5']], 200, '1');
  await recipe(cake.id, [
    [flour, '1'],
    [filling, '0.4'],
    // Ninguém controla o açúcar.
    [sugar, '0.1'],
  ]);
  await move(flour.id, 'ENTRY', '3');
  await move(filling.id, 'ENTRY', '0.3');
  await move(milk.id, 'ENTRY', '1');
  const stock = async () =>
    Object.fromEntries(
      (await get<(Product & { name: string })[]>('')).map((item) => [item.name, item.stock]),
    );
  const produce = async (id: string, quantity: string, status = 200, key = randomUUID()) =>
    (await person.http.post(`${base}/${id}/productions`).send({ id: key, quantity }).expect(status))
      .body as Product;
  return { ...me, stock, produce };
}

describe('produção', () => {
  it('gasta o que a receita pede, soma o pronto e pode ser desfeita', async () => {
    const { person, base, cake, flour, stock, produce, get, actions } = await withRecipes();
    const before = await stock();
    const id = randomUUID();
    await Promise.all([produce(cake.id, '4', 200, id), produce(cake.id, '4', 200, id)]);
    // 0,8 de recheio: 0,3 prontos e 0,5 feitos com 0,25 de leite.
    expect(await stock()).toEqual({
      Bolo: '4',
      Farinha: '1',
      Recheio: '0',
      Leite: '0.75',
      Açúcar: null,
    });
    await produce(cake.id, '5', 409, id);
    const production = { id, productName: 'Bolo', quantity: '4', reversed: false };
    expect((await get<object[]>(`${flour.id}/stock-movements`))[0]).toMatchObject({
      kind: 'PRODUCTION',
      quantity: '-2',
      production,
    });
    for (let time = 0; time < 2; time++) {
      await person.http.post(`${base}/${cake.id}/productions/${id}/reversal`).expect(200);
    }
    expect(await stock()).toEqual({ ...before, Bolo: '0' });
    expect((await actions()).slice(-2)).toEqual(['PRODUCTION_RECORDED', 'PRODUCTION_REVERSED']);
  });

  it('grava mesmo se faltar algo, e o saldo mostra o que falta', async () => {
    const { cake, stock, produce } = await withRecipes();
    await produce(cake.id, '10');
    expect(await stock()).toMatchObject({ Bolo: '10', Farinha: '-2', Leite: '0.15' });
  });

  it('sem ficha técnica, não produz', async () => {
    const { flour, produce } = await withRecipes();
    await produce(flour.id, '1', 409);
    await produce(flour.id, '0', 400);
  });
});

describe('venda', () => {
  async function shop() {
    const me = await withRecipes();
    const { person, companyId } = me;
    const post = async (path: string, body: object, status = 201) =>
      (await person.http.post(`/v1/companies/${companyId}/${path}`).send(body).expect(status))
        .body as {
        id: string;
        items: { productId: string | null }[];
      };
    const contact = await post('contacts', { name: 'Ana Fictícia' });
    const category = await post('financial-categories', { name: 'Vendas', kind: 'INCOME' });
    const quote = (items: object[], status = 201) =>
      post(
        'quotes',
        {
          id: randomUUID(),
          contactId: contact.id,
          issueDate: '2025-03-10',
          items: items.map((item) => ({ description: 'Item', unitPrice: '10', ...item })),
        },
        status,
      );
    const sale = {
      id: randomUUID(),
      categoryId: category.id,
      saleDate: '2025-03-12',
      payment: { when: 'LATER', dueDate: '2025-04-10', installments: 1 },
    };
    const approve = (id: string) => post(`quotes/${id}/approval`, sale, 200);
    return { ...me, quote, approve };
  }

  it('tira o pronto e, no que falta, os insumos, uma vez só', async () => {
    const { cake, flour, move, quote, approve, stock, get } = await shop();
    await move(cake.id, 'ENTRY', '1');
    const { id, items } = await quote([
      { productId: cake.id, quantity: '2' },
      { productId: cake.id, quantity: '1' },
      { quantity: '5' },
    ]);
    expect(items[0]!.productId).toBe(cake.id);
    expect(items[2]!.productId).toBeNull();
    // Só a aprovação mexe no estoque.
    expect(await stock()).toMatchObject({ Bolo: '1', Farinha: '3' });
    await Promise.all([approve(id), approve(id)]);
    // Faltaram 2 kg: 1 de farinha e 0,4 de recheio, com 0,3 prontos.
    expect(await stock()).toEqual({
      Bolo: '0',
      Farinha: '2',
      Recheio: '0',
      Leite: '0.95',
      Açúcar: null,
    });
    expect((await get<object[]>(`${flour.id}/stock-movements`))[0]).toMatchObject({
      kind: 'SALE',
      quote: { id, number: 1 },
    });
  });

  it('vender um serviço baixa os insumos da ficha, sem arredondar o serviço', async () => {
    const { flour, milk, product, recipe, quote, approve, stock } = await shop();
    const unit = { kind: 'SERVICE', unit: 'UNIT' };
    const delivery = await product('Entrega', unit);
    const party = await product('Festa', { ...unit, forSale: true });
    await recipe(delivery.id, [[flour, '1']], 200, '1');
    await recipe(
      party.id,
      [
        [delivery, '0.5'],
        [milk, '0.2'],
      ],
      200,
      '1',
    );
    const before = await stock();
    const { id } = await quote([{ productId: party.id, quantity: '1.5' }]);
    await approve(id);
    expect(await stock()).toEqual({
      ...before,
      Entrega: null,
      Festa: null,
      Farinha: '2.25',
      Leite: '0.7',
    });
  });

  it('o par sai inteiro, e a dúzia pode sair pela metade', async () => {
    const { product, move, quote, approve, stock } = await shop();
    const socks = await product('Meia', { unit: 'PAIR' });
    const eggs = await product('Ovo', { unit: 'DOZEN' });
    await move(socks.id, 'ENTRY', '10');
    await move(eggs.id, 'ENTRY', '10');
    const { id } = await quote([
      { productId: socks.id, quantity: '1.5' },
      { productId: eggs.id, quantity: '1.5' },
    ]);
    await approve(id);
    expect(await stock()).toMatchObject({ Meia: '8', Ovo: '8.5' });
  });

  it('recusa um produto de outra empresa', async () => {
    const [me, other] = [await shop(), await bakery()];
    await me.quote([{ productId: other.cake.id, quantity: '1' }], 404);
  });
});

it('guarda a quantidade do aviso de estoque baixo', async () => {
  const { flour, change } = await bakery();
  expect(await change(flour.id, { minStock: '2.5' })).toMatchObject({ minStock: '2.5' });
  await change(flour.id, { minStock: '-1' }, 400);
  expect(await change(flour.id, { minStock: null })).toMatchObject({ minStock: null });
});
