import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuditService } from '../src/modules/platform/index.ts';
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
interface Title {
  id: string;
  status: string;
  amount: string;
  dueDate: string;
  card: Item | null;
}
interface Entry {
  id: string;
  description: string;
  account: Item;
  invoicePayment: { id: string; dueDate: string; card: Item } | null;
  reversal: { reason: string } | null;
}

/** Empresa com banco, categorias e um cartão que fecha no dia 25 e vence no dia 5. */
async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async <T = Item>(path: string, body: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(body).expect(status)).body as T;
  const get = async <T>(path: string) =>
    (await person.http.get(`${base}/${path}`).expect(200)).body as T;
  const account = await post('financial-accounts', {
    name: 'Banco',
    kind: 'CHECKING',
    openingBalance: '1000',
    openingDate: '2025-01-01',
  });
  const fuel = await post('financial-categories', { name: 'Combustível', kind: 'EXPENSE' });
  const sales = await post('financial-categories', { name: 'Vendas', kind: 'INCOME' });
  const card = await post('credit-cards', { name: 'Cartão azul', closingDay: 25, dueDay: 5 });
  const cards = `credit-cards/${card.id}`;
  const purchase = (change: object = {}, status?: number, path = 'financial-titles') =>
    post<Title>(
      path,
      {
        id: randomUUID(),
        categoryId: fuel.id,
        cardId: card.id,
        amount: '100',
        description: 'Abastecimento',
        competenceDate: '2025-01-20',
        dueDate: '2025-02-05',
        ...change,
      },
      status,
    );
  const payment = (change: object = {}) => ({
    id: randomUUID() as string,
    dueDate: '2025-02-05',
    accountId: account.id,
    amount: '100',
    paymentDate: '2025-02-05',
    ...change,
  });
  return {
    person,
    tenantId,
    base,
    post,
    get,
    account,
    fuel,
    sales,
    card,
    cards,
    purchase,
    payment,
    pay: (data: object, status?: number) => post(`${cards}/invoice-payments`, data, status),
    change: (data: object) => person.http.patch(`${base}/${cards}`).send(data),
    titles: async (query = '') =>
      await get<{ payable: string; titles: Title[] }>(`financial-titles${query}`),
    entries: async (month: string) =>
      (await get<{ entries: Entry[] }>(`financial-entries?month=${month}`)).entries,
    closing: async (month: string) =>
      (await get<{ total: { closing: string } }>(`financial-cash-flow?month=${month}`)).total
        .closing,
    actions: () =>
      test.database.withTenant(tenantId, async (tx) =>
        (await tx.auditEvent.findMany({ orderBy: { occurredAt: 'asc' } }))
          .map(({ action }) => action)
          .filter((action) => /CARD/.test(action)),
      ),
  };
}

describe('cartão', () => {
  it('é cadastrado, muda, é arquivado e volta, com auditoria', async () => {
    const target = await owner();
    await target.change({ name: 'Cartão da loja', dueDay: 10 }).expect(200);
    await target.change({ dueDay: 10 }).expect(200);
    await target.change({ archived: true }).expect(200);
    const { body } = await target.change({ archived: false }).expect(200);
    expect(body).toEqual({
      id: target.card.id,
      name: 'Cartão da loja',
      closingDay: 25,
      dueDay: 10,
      archived: false,
    });
    expect(await target.get('credit-cards')).toEqual([body]);
    expect(await target.actions()).toEqual([
      'CREDIT_CARD_CREATED',
      'CREDIT_CARD_CHANGED',
      'CREDIT_CARD_ARCHIVED',
      'CREDIT_CARD_RESTORED',
    ]);
  });

  it('não repete o nome entre os ativos', async () => {
    const target = await owner();
    const same = { name: 'CARTÃO AZUL', closingDay: 1, dueDay: 8 };
    await target.post('credit-cards', same, 409);
    await target.change({ archived: true }).expect(200);
    await target.post('credit-cards', same);
    await target.change({ archived: false }).expect(409);
  });

  it.each([{ name: ' ' }, { closingDay: 0 }, { dueDay: 32 }, { dueDay: 1.5 }, { closingDay: '5' }])(
    'recusa %j',
    async (invalid) => {
      const target = await owner();
      await target.post(
        'credit-cards',
        { name: 'Novo', closingDay: 1, dueDay: 8, ...invalid },
        400,
      );
      await target.change(invalid).expect(400);
      await target.change({}).expect(400);
    },
  );
});

describe('compra no cartão', () => {
  it('conta no resultado do dia da compra e não mexe no saldo', async () => {
    const target = await owner();
    expect(await target.purchase()).toMatchObject({
      status: 'OPEN',
      card: { id: target.card.id, name: 'Cartão azul' },
    });
    expect(await target.get('financial-result?month=2025-01')).toMatchObject({ expense: '100.00' });
    expect(await target.closing('2025-01')).toBe('1000.00');
    expect((await target.titles()).payable).toBe('100.00');
  });

  it('parcelada, cai em uma fatura por mês, no dia de vencimento do cartão', async () => {
    const target = await owner();
    await target.change({ dueDay: 31 }).expect(200);
    const plan = await target.purchase(
      { amount: '100', installments: 3, dueDate: '2025-02-28' },
      201,
      'financial-titles/installments',
    );
    expect(plan).toMatchObject([
      { amount: '33.34', dueDate: '2025-02-28' },
      { amount: '33.33', dueDate: '2025-03-31' },
      { amount: '33.33', dueDate: '2025-04-30' },
    ]);
  });

  it('recusa entrada, vencimento que não é de fatura, cartão arquivado ou de outro cliente', async () => {
    const [target, stranger] = [await owner(), await owner()];
    await target.purchase({ categoryId: target.sales.id }, 400);
    await target.purchase({ dueDate: '2025-02-06' }, 400);
    await target.purchase(
      { dueDate: '2025-02-06', installments: 2 },
      400,
      'financial-titles/installments',
    );
    await target.purchase({ cardId: stranger.card.id }, 404);
    await target.change({ archived: true }).expect(200);
    await target.purchase({}, 409);
    expect((await target.titles()).titles).toEqual([]);
  });

  it('é devida ao cartão, e não ao fornecedor', async () => {
    const target = await owner();
    const contact = await target.post('contacts', { name: 'Posto Fictício' });
    await target.purchase({ contactId: contact.id });
    await target.purchase({ contactId: contact.id, cardId: null, amount: '7' });
    expect(await target.titles(`?contactId=${contact.id}`)).toMatchObject({ payable: '7.00' });
  });

  it('não é paga sozinha, mas pode ser cancelada antes da fatura', async () => {
    const target = await owner();
    const { id } = await target.purchase();
    const settlement = { ...target.payment(), dueDate: undefined };
    await target.post(`financial-titles/${id}/settlements`, settlement, 409);
    await target.post(`financial-titles/${id}/cancellation`, { reason: 'Engano' }, 200);
    await target.pay(target.payment(), 409);
  });
});

describe('pagamento da fatura', () => {
  it('baixa todas as compras do vencimento, e só então o saldo cai', async () => {
    const target = await owner();
    await target.purchase();
    await target.purchase({ amount: '50.10', description: 'Papel' });
    const next = await target.purchase({ dueDate: '2025-03-05' });
    const payment = target.payment({ amount: '150.10' });
    expect(await target.pay(payment)).toEqual({ ...payment, reversal: null });
    // O mesmo pedido, repetido, não paga de novo.
    await target.pay(payment);

    expect(await target.closing('2025-01')).toBe('1000.00');
    expect(await target.closing('2025-02')).toBe('849.90');
    const entries = await target.entries('2025-02');
    expect(entries.map(({ description }) => description).sort()).toEqual([
      'Abastecimento',
      'Papel',
    ]);
    expect(entries[0]!.invoicePayment).toEqual({
      id: payment.id,
      dueDate: '2025-02-05',
      card: { id: target.card.id, name: 'Cartão azul' },
    });
    expect((await target.titles()).titles.map(({ id }) => id)).toEqual([next.id]);
    expect(await target.get('financial-result?month=2025-02')).toMatchObject({ expense: '0.00' });
    await target.pay(target.payment({ amount: '150.10' }), 409);
  });

  it('é estornado inteiro, e a fatura pode ser paga de novo', async () => {
    const target = await owner();
    await target.purchase();
    await target.purchase({ description: 'Papel' });
    const payment = target.payment({ amount: '200' });
    await target.pay(payment);
    const [entry] = await target.entries('2025-02');
    await target.post(`financial-entries/${entry!.id}/reversal`, { reason: 'Só uma' }, 409);
    const path = `${target.cards}/invoice-payments/${payment.id}/reversal`;
    const reversed = { reversal: { reason: 'Conta errada' } };
    expect(await target.post(path, { reason: 'Conta errada' }, 200)).toMatchObject(reversed);
    expect(await target.post(path, { reason: 'Outro motivo' }, 200)).toMatchObject(reversed);
    expect(await target.closing('2025-02')).toBe('1000.00');
    expect((await target.titles()).payable).toBe('200.00');
    await target.pay(target.payment({ amount: '200' }));
    expect(await target.closing('2025-02')).toBe('800.00');
    expect((await target.actions()).slice(1)).toEqual([
      'CARD_INVOICE_PAID',
      'CARD_INVOICE_PAYMENT_REVERSED',
      'CARD_INVOICE_PAID',
    ]);
  });

  it('dois pagamentos ao mesmo tempo não pagam duas vezes', async () => {
    const target = await owner();
    await target.purchase();
    const same = target.payment();
    await Promise.all([target.pay(same), target.pay(same)]);
    await target.purchase({ dueDate: '2025-03-05' });
    const march = { dueDate: '2025-03-05', paymentDate: '2025-03-05' };
    const results = await Promise.all(
      [target.payment(march), target.payment(march)].map((data) =>
        target.person.http.post(`${target.base}/${target.cards}/invoice-payments`).send(data),
      ),
    );
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await target.entries('2025-03')).toHaveLength(1);
    expect(await target.entries('2025-02')).toHaveLength(1);
  });

  it('recusa total diferente, id repetido, conta sem saldo inicial e dados inválidos', async () => {
    const [target, stranger] = [await owner(), await owner()];
    await target.purchase();
    await target.pay(target.payment({ amount: '99.99' }), 409);
    await target.pay(target.payment({ accountId: stranger.account.id }), 404);
    await target.pay(target.payment({ paymentDate: '2024-12-31' }), 400);
    await target.pay(target.payment({ paymentDate: '2099-01-01' }), 400);
    await target.pay(target.payment({ dueDate: 'x' }), 400);
    await stranger.post(`${target.cards}/invoice-payments`, stranger.payment(), 404);
    const payment = target.payment();
    await target.pay(payment);
    await target.pay({ ...payment, paymentDate: '2025-02-04' }, 409);
    await stranger.post(
      `${target.cards}/invoice-payments/${payment.id}/reversal`,
      { reason: 'x' },
      404,
    );
    expect(await target.entries('2025-02')).toHaveLength(1);
  });

  it('sem o registro de auditoria, nada é pago', async () => {
    const target = await owner();
    await target.purchase();
    const audit = test.app.get(AuditService, { strict: false });
    const record = vi.spyOn(audit, 'record').mockRejectedValue(new Error('falha simulada'));
    await target.pay(target.payment(), 500);
    record.mockRestore();
    expect((await target.titles()).payable).toBe('100.00');
    expect(await target.closing('2025-02')).toBe('1000.00');
  });
});
