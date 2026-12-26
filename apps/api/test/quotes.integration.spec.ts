import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Quote {
  id: string;
  number: number;
  status: string;
  total: string;
  items: { quantity: string; unitPrice: string; total: string }[];
  sale: { entryId: string | null; titleId: string | null; date: string } | null;
}

/** Empresa com uma conta, uma categoria de cada tipo e um cliente. */
async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async <T = Quote>(path: string, body: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(body).expect(status)).body as T;
  const get = async <T>(path: string, status = 200) =>
    (await person.http.get(`${base}/${path}`).expect(status)).body as T;
  const put = async <T = Quote>(path: string, body: object, status = 200) =>
    (await person.http.put(`${base}/${path}`).send(body).expect(status)).body as T;
  const account = await post('financial-accounts', {
    name: 'Banco',
    kind: 'CHECKING',
    openingBalance: '0',
    openingDate: '2025-01-01',
  });
  const sales = await post('financial-categories', { name: 'Vendas', kind: 'INCOME' });
  const rent = await post('financial-categories', { name: 'Aluguel', kind: 'EXPENSE' });
  const ana = await post('contacts', { name: 'Ana Fictícia', document: '529.982.247-25' });
  const data = (change: object = {}) => ({
    id: randomUUID() as string,
    contactId: ana.id,
    issueDate: '2025-03-10',
    validUntil: '2025-03-20',
    discount: '5',
    notes: 'Entrega no sábado.\r\nPagamento por Pix.',
    items: [
      { description: 'Bolo de chocolate', quantity: '1.5', unitPrice: '45.90' },
      { description: 'Docinhos', quantity: '100', unitPrice: '1.2' },
    ],
    ...change,
  });
  const sale = (payment: object = { when: 'NOW', accountId: account.id }, change: object = {}) => ({
    id: randomUUID() as string,
    categoryId: sales.id,
    saleDate: '2025-03-12',
    payment,
    ...change,
  });
  const actions = () =>
    test.database.withTenant(tenantId, async (tx) =>
      (await tx.auditEvent.findMany({ where: { tenantId }, orderBy: { occurredAt: 'asc' } }))
        .map(({ action }) => action)
        .filter((action) => /QUOTE|ENTRY|TITLE|INSTALLMENTS/.test(action)),
    );
  return { person, tenantId, base, post, get, put, account, sales, rent, ana, data, sale, actions };
}

describe('orçamento', () => {
  it('soma os itens, tira o desconto e numera em sequência', async () => {
    const me = await owner();
    const data = me.data();
    const quote = await me.post('quotes', data);
    expect(quote).toEqual({
      ...data,
      contactId: undefined,
      number: 1,
      status: 'OPEN',
      contact: { id: me.ana.id, name: 'Ana Fictícia', document: '52998224725' },
      discount: '5.00',
      notes: 'Entrega no sábado.\nPagamento por Pix.',
      items: [
        // 1,5 × 45,90 = 68,85
        {
          description: 'Bolo de chocolate',
          productId: null,
          quantity: '1.5',
          unitPrice: '45.90',
          total: '68.85',
        },
        {
          description: 'Docinhos',
          productId: null,
          quantity: '100',
          unitPrice: '1.20',
          total: '120.00',
        },
      ],
      total: '183.85',
      vehicle: null,
      result: {
        cost: '0.00',
        profit: '183.85',
        perKm: null,
        withoutCost: ['Bolo de chocolate', 'Docinhos'],
      },
      sale: null,
    });
    expect(await me.get(`quotes/${quote.id}`)).toEqual(quote);
    // Repetir não duplica; outros dados com o mesmo identificador são recusados.
    expect(await me.post('quotes', data)).toEqual(quote);
    await me.post('quotes', { ...data, discount: '6' }, 409);
    const many = await Promise.all(
      Array.from({ length: 5 }, () => me.post('quotes', me.data({ discount: undefined }))),
    );
    expect(many.map(({ number }) => number).sort()).toEqual([2, 3, 4, 5, 6]);
    expect((await me.get<Quote[]>('quotes')).map(({ number }) => number)).toEqual([
      6, 5, 4, 3, 2, 1,
    ]);
    // Um orçamento sozinho não mexe no Financeiro.
    expect(await me.get('financial-titles')).toMatchObject({ receivable: '0.00', titles: [] });
  });

  it('cada empresa tem a sua numeração', async () => {
    const [a, b] = [await owner(), await owner()];
    await a.post('quotes', a.data());
    expect(await b.post('quotes', b.data())).toMatchObject({ number: 1 });
  });

  it('muda enquanto está aberto', async () => {
    const me = await owner();
    const { id, ...data } = me.data();
    await me.post('quotes', { id, ...data });
    const change = {
      ...data,
      validUntil: null,
      notes: ' ',
      discount: '0',
      items: [{ description: 'Torta', quantity: '2', unitPrice: '30' }],
    };
    const changed = await me.put(`quotes/${id}`, change);
    expect(changed).toMatchObject({ number: 1, total: '60.00', validUntil: null, notes: null });
    expect(changed.items).toHaveLength(1);
    expect(await me.put(`quotes/${id}`, change)).toEqual(changed);
    expect(await me.actions()).toEqual(['QUOTE_CREATED', 'QUOTE_CHANGED']);
  });

  it('recusa dados inválidos, com o motivo', async () => {
    const me = await owner();
    const item = { description: 'Bolo', quantity: '1', unitPrice: '10' };
    const cases: [object, string][] = [
      [{ items: [] }, 'Informe de 1 a 50 itens.'],
      [{ items: Array(51).fill(item) }, 'Informe de 1 a 50 itens.'],
      [{ items: [{ ...item, quantity: '0' }] }, 'Informe a quantidade'],
      [{ items: [{ ...item, quantity: 1 }] }, 'Informe a quantidade'],
      [{ items: [{ ...item, quantity: '1.2345' }] }, 'Informe a quantidade'],
      [{ items: [{ ...item, unitPrice: '-1' }] }, 'Informe o preço'],
      [{ items: [{ ...item, description: ' ' }] }, 'Descreva o produto'],
      [{ items: [{ ...item, quantity: '999999', unitPrice: '9999999999999.99' }] }, 'alto demais'],
      [{ discount: '188.85' }, 'precisa ser maior que zero'],
      [{ discount: '-1' }, 'Informe o desconto'],
      [{ validUntil: '2025-03-09' }, 'A validade não pode ser antes'],
      [{ notes: 'a\u0000b' }, 'As observações'],
      [{ contactId: null }, 'Escolha o cliente.'],
    ];
    for (const [change, message] of cases) {
      const { message: answer } = await me.post<{ message: string }>(
        'quotes',
        me.data(change),
        400,
      );
      expect(answer).toContain(message);
    }
    await me.post('quotes', me.data({ contactId: randomUUID() }), 404);
    await me.person.http
      .patch(`${me.base}/contacts/${me.ana.id}`)
      .send({ archived: true })
      .expect(200);
    await me.post('quotes', me.data(), 409);
    await me.get('quotes?status=OUTRA', 400);
  });
});

describe('resposta do cliente', () => {
  it('aprovado e já recebido, vira uma receita na conta, uma única vez', async () => {
    const me = await owner();
    const { id } = await me.post('quotes', me.data());
    const sale = me.sale();
    const [approved, repeated] = await Promise.all([
      me.post(`quotes/${id}/approval`, sale, 200),
      me.post(`quotes/${id}/approval`, sale, 200),
    ]);
    expect(repeated).toEqual(approved);
    expect(approved).toMatchObject({
      status: 'APPROVED',
      sale: { entryId: sale.id, titleId: null, date: '2025-03-12' },
    });
    const month = await me.get<{ income: string; entries: object[] }>(
      'financial-entries?month=2025-03',
    );
    expect(month.income).toBe('183.85');
    expect(month.entries).toEqual([
      expect.objectContaining({
        id: sale.id,
        description: 'Venda do orçamento 1',
        competenceDate: '2025-03-12',
        paymentDate: '2025-03-12',
        contact: { id: me.ana.id, name: 'Ana Fictícia' },
      }),
    ]);
    // Vendido, não muda mais.
    await me.post(`quotes/${id}/approval`, me.sale(), 409);
    await me.put(`quotes/${id}`, me.data({ discount: '0' }), 409);
    await me.post(`quotes/${id}/refusal`, {}, 409);
    await me.post(`quotes/${id}/reopening`, {}, 409);
    expect(await me.get('quotes')).toEqual([]);
    expect(await me.get('quotes?status=APPROVED')).toEqual([approved]);
    expect(await me.actions()).toEqual([
      'QUOTE_CREATED',
      'FINANCIAL_ENTRY_CREATED',
      'QUOTE_APPROVED',
    ]);
  });

  it('aprovado e a receber, vira um valor em aberto ou parcelas', async () => {
    const me = await owner();
    const single = await me.post('quotes', me.data());
    const later = (installments: number) => ({
      when: 'LATER',
      dueDate: '2025-04-10',
      installments,
    });
    const sale = me.sale(later(1));
    expect(await me.post(`quotes/${single.id}/approval`, sale, 200)).toMatchObject({
      sale: { entryId: null, titleId: sale.id, date: '2025-03-12' },
    });
    const parts = await me.post('quotes', me.data());
    const plan = me.sale(later(3));
    await me.post(`quotes/${parts.id}/approval`, plan, 200);
    await me.post(`quotes/${parts.id}/approval`, plan, 200);
    const { receivable, titles } = await me.get<{
      receivable: string;
      titles: { description: string; amount: string; dueDate: string }[];
    }>('financial-titles');
    expect(receivable).toBe('367.70');
    expect(
      titles.map(({ description, amount, dueDate }) => [description, amount, dueDate]),
    ).toEqual(
      expect.arrayContaining([
        ['Venda do orçamento 1', '183.85', '2025-04-10'],
        ['Venda do orçamento 2 (1/3)', '61.29', '2025-04-10'],
        ['Venda do orçamento 2 (3/3)', '61.28', '2025-06-10'],
      ]),
    );
  });

  it('uma venda recusada pelo Financeiro não aprova o orçamento', async () => {
    const me = await owner();
    const { id } = await me.post('quotes', me.data());
    const cases: [object, number, string][] = [
      [me.sale(undefined, { categoryId: me.rent.id }), 400, 'categoria de receita'],
      [me.sale(undefined, { saleDate: '2024-12-31' }), 400, 'saldo inicial'],
      [me.sale(undefined, { saleDate: '2099-01-01' }), 400, 'até hoje'],
      [me.sale({ when: 'NOW' }), 400, 'Escolha a conta.'],
      [me.sale({ when: 'NOW', accountId: randomUUID() }), 404, 'Conta não encontrada'],
      [me.sale({ when: 'LATER', installments: 1 }), 400, 'data de vencimento'],
      [me.sale({ when: 'LATER', dueDate: '2025-04-01', installments: 0 }), 400, 'parcelas'],
      [me.sale({ when: 'SEMPRE' }), 400, 'Diga se já recebeu'],
      [{}, 400, 'Diga se já recebeu'],
    ];
    for (const [sale, status, message] of cases) {
      const answer = await me.post<{ message: string }>(`quotes/${id}/approval`, sale, status);
      expect(answer.message).toContain(message);
    }
    expect(await me.get(`quotes/${id}`)).toMatchObject({ status: 'OPEN', sale: null });
    const cheap = await me.post('quotes', me.data({ discount: '188.84' }));
    const parts = me.sale({ when: 'LATER', dueDate: '2025-04-01', installments: 2 });
    const { message } = await me.post<{ message: string }>(
      `quotes/${cheap.id}/approval`,
      parts,
      400,
    );
    expect(message).toContain('pelo menos um centavo');
    expect(await me.get('financial-entries?month=2025-03')).toMatchObject({ entries: [] });
  });

  it('recusado, pode ser reaberto', async () => {
    const me = await owner();
    const { id } = await me.post('quotes', me.data());
    await me.post(`quotes/${id}/refusal`, {}, 200);
    expect(await me.post(`quotes/${id}/refusal`, {}, 200)).toMatchObject({ status: 'DECLINED' });
    await me.post(`quotes/${id}/approval`, me.sale(), 409);
    await me.put(`quotes/${id}`, me.data({ discount: '1' }), 409);
    expect(await me.get('quotes?status=DECLINED')).toHaveLength(1);
    expect(await me.post(`quotes/${id}/reopening`, {}, 200)).toMatchObject({ status: 'OPEN' });
    await me.post(`quotes/${id}/approval`, me.sale(), 200);
    expect((await me.actions()).slice(0, 3)).toEqual([
      'QUOTE_CREATED',
      'QUOTE_DECLINED',
      'QUOTE_REOPENED',
    ]);
  });

  it('o banco não aceita aprovado sem venda nem venda sem aprovação', async () => {
    const me = await owner();
    const { id } = await me.post('quotes', me.data());
    const { tenantId } = me;
    const update = (data: object) =>
      test.database.withTenant(tenantId, (tx) =>
        tx.quote.update({ where: { tenantId_id: { tenantId, id } }, data }),
      );
    await expect(update({ approvedAt: new Date() })).rejects.toThrow('quote_sale');
    await expect(update({ saleDate: new Date() })).rejects.toThrow('quote_sale');
    await expect(update({ number: 9 })).rejects.toThrow('permission denied');
  });
});
