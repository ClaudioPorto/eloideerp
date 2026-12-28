import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Invoice {
  id: string;
  cancelled: boolean;
  supplier: { id: string; name: string };
  purchaseOrder: { id: string; number: number } | null;
  items: { product: { id: string; name: string } | null }[];
  expense: { entryId: string | null; titleId: string | null } | null;
  message: string;
}

const KEY = '3525011144477700016155001000000123100000123';
const CNPJ = '11222333000181';

const SUPPLIER = {
  name: 'Atacado Fictício',
  document: CNPJ,
  email: null,
  phone: '1133334444',
};

/** Empresa com um banco, um cartão e uma categoria de despesa. */
async function shop() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async <T = { id: string }>(path: string, data: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(data).expect(status)).body as T;
  const get = async <T>(path: string) =>
    (await person.http.get(`${base}/${path}`).expect(200)).body as T;
  const account = await post('financial-accounts', {
    name: 'Banco',
    kind: 'CHECKING',
    openingBalance: '1000',
    openingDate: '2025-01-01',
  });
  const category = await post('financial-categories', { name: 'Mercadorias', kind: 'EXPENSE' });
  const send = (data: object = {}, status = 201) =>
    post<Invoice>('purchase-invoices', { ...invoice(), ...data }, status);
  const expense = (payment: object, data: object = {}) => ({
    id: randomUUID(),
    categoryId: category.id,
    amount: '120.50',
    purchaseDate: '2025-02-01',
    payment,
    ...data,
  });
  const cancel = (id: string, status = 200) =>
    post<Invoice>(`purchase-invoices/${id}/cancellation`, {}, status);
  const actions = () =>
    test.database.withTenant(tenantId, async (tx) =>
      (await tx.auditEvent.findMany({ orderBy: { occurredAt: 'asc' } })).map(
        ({ action }) => action,
      ),
    );
  return { person, base, post, get, account, category, send, expense, cancel, actions };
}

const line = (data: object = {}) => ({
  code: '789',
  description: 'REFRIG LATA 350ML CX12',
  unit: 'CX',
  quantity: '2.0000',
  unitsEach: '12',
  total: '100.50',
  product: { kind: 'PRODUCT', name: 'Refrigerante lata', unit: 'UNIT', forSale: true },
  ...data,
});

const service = line({
  code: null,
  description: 'Entrega',
  unit: null,
  quantity: '1',
  unitsEach: '1',
  total: '20',
  product: { kind: 'SERVICE', name: 'Entrega' },
});

const invoice = () => ({
  id: randomUUID(),
  source: 'XML',
  accessKey: `${KEY}1`,
  number: '123',
  series: '1',
  issueDate: '2025-02-01',
  total: '120.50',
  supplier: SUPPLIER,
  items: [line(), service],
});

describe('importar', () => {
  it('cadastra o que falta, soma no estoque na unidade certa e guarda o preço', async () => {
    const { get, send, actions } = await shop();
    const data = invoice();
    const created = await send(data);
    expect(created).toMatchObject({
      number: '123',
      total: '120.50',
      cancelled: false,
      supplier: { name: 'Atacado Fictício' },
      items: [
        { quantity: '2', unitsEach: '12', product: { name: 'Refrigerante lata', unit: 'UNIT' } },
        { product: { name: 'Entrega', kind: 'SERVICE' } },
      ],
      expense: null,
    });
    expect(await send(data)).toEqual(created);
    expect(await get(`purchase-invoices/${created.id}`)).toEqual(created);
    expect(await get('purchase-invoices')).toEqual([created]);
    expect(await get('contacts')).toMatchObject([
      { document: CNPJ, phone: '1133334444', isSupplier: true, isCustomer: false },
    ]);
    const [can, delivery] = created.items.map(({ product }) => product!);
    expect(await get(`products/${can!.id}`)).toMatchObject({
      stock: '24',
      forSale: true,
      supplier: { id: created.supplier.id },
      suppliers: [{ package: { name: 'CX', quantity: '12' }, price: '50.25' }],
      costing: { unit: '4.1875' },
    });
    expect(await get(`products/${delivery!.id}`)).toMatchObject({ stock: null, supplier: null });
    expect(await get(`products/${can!.id}/stock-movements`)).toMatchObject([
      { kind: 'ENTRY', quantity: '24', purchaseInvoice: { id: created.id, number: '123' } },
    ]);
    expect((await actions()).filter((action) => /INVOICE|CONTACT|PRODUCT_C/.test(action))).toEqual([
      'CONTACT_CREATED',
      'PRODUCT_CREATED',
      'PRODUCT_CREATED',
      'PURCHASE_INVOICE_IMPORTED',
    ]);
  });

  it('usa o cadastro que já existe: pelo documento, pelo nome e pelo produto escolhido', async () => {
    const { get, post, send } = await shop();
    const byName = await post('contacts', { name: 'ATACADO fictício', isSupplier: false });
    const flour = await post('products', { kind: 'PRODUCT', name: 'Farinha', unit: 'KILOGRAM' });
    const items = [
      line({ quantity: '1.5', unitsEach: '1', total: '9.00', product: { id: flour.id } }),
      line({ description: 'Sacola', product: null }),
    ];
    const first = await send({ items });
    expect(first.supplier.id).toBe(byName.id);
    expect(first.items[1]!.product).toBeNull();
    expect(await get('contacts')).toMatchObject([{ document: CNPJ, isSupplier: true }]);
    const second = await send({
      items,
      ...{ accessKey: null, number: '124' },
      supplier: { ...SUPPLIER, name: 'Outro nome na nota' },
    });
    expect(second.supplier.id).toBe(byName.id);
    expect(await get(`products/${flour.id}`)).toMatchObject({
      stock: '3',
      suppliers: [{ package: null, price: '6.00' }],
    });
    // Uma filial tem o mesmo nome e outro CNPJ.
    const branch = await send({
      items,
      ...{ accessKey: null, supplier: { ...SUPPLIER, document: '11444777000161' } },
    });
    expect(branch.supplier.name).toBe('Atacado Fictício (11444777000161)');
    // O fornecedor escolhido à mão, sem documento, passa a ter o da nota.
    const chosen = await post('contacts', { name: 'Escolhido' });
    await send({
      items,
      ...{ accessKey: null, supplier: { id: chosen.id, document: '11222333000262' } },
    });
    const contacts = await get<{ id: string; document: string }[]>('contacts');
    expect(contacts.find(({ id }) => id === chosen.id)?.document).toBe('11222333000262');
  });

  it('quem compra solto não perde a embalagem do fornecedor', async () => {
    const { get, send } = await shop();
    const { items, supplier } = await send();
    const { id } = items[0]!.product!;
    await send({
      ...{ accessKey: null, number: '125', supplier: { id: supplier.id } },
      items: [line({ unit: 'UN', quantity: '3', unitsEach: '1', total: '15', product: { id } })],
    });
    expect(await get(`products/${id}`)).toMatchObject({
      stock: '27',
      suppliers: [{ package: { name: 'CX', quantity: '12' }, price: '60.00' }],
    });
  });

  it('recusa a mesma nota duas vezes, com ou sem a chave', async () => {
    const { send } = await shop();
    await send();
    const repeated = /já foi importada/;
    expect((await send({}, 409)).message).toMatch(repeated);
    expect((await send({ accessKey: null }, 409)).message).toMatch(repeated);
    // Outro valor com o mesmo número é outra nota.
    await send({
      ...{ accessKey: null, total: '7' },
      items: [line({ product: null })],
    });
  });

  it('se algo falha, nada fica gravado', async () => {
    const { get, send, expense } = await shop();
    const missing = expense({ when: 'NOW', accountId: randomUUID() });
    await send({ expense: missing }, 404);
    expect(await get('contacts')).toEqual([]);
    expect(await get('products')).toEqual([]);
    expect(await get('purchase-invoices')).toEqual([]);
  });

  it.each([
    [{ items: [] }, 'Informe de 1 a 200 itens.'],
    [{ accessKey: '123' }, 'A chave de acesso não está completa.'],
    [{ total: '0' }, 'Informe o valor total da nota, maior que zero.'],
    [{ issueDate: '2999-01-01' }, 'Informe a data da nota, até hoje.'],
    [{ supplier: { name: '' } }, 'Informe o nome, com até 120 caracteres.'],
    [{ supplier: { ...SUPPLIER, document: '1' } }, 'CPF ou CNPJ inválido. Confira os caracteres.'],
    [
      { items: [line({ quantity: '0' })] },
      'Informe a quantidade de cada item, maior que zero e com até quatro casas decimais.',
    ],
    [
      { items: [line({ quantity: '1.5', unitsEach: '1' })] },
      '“Refrigerante lata” é contado em unidades inteiras. Confira a quantidade e quantas vêm em cada embalagem.',
    ],
  ])('recusa %j', async (data, message) => {
    const { send } = await shop();
    expect((await send(data, 400)).message).toBe(message);
  });

  it('explica o nome que já existe', async () => {
    const { post, send } = await shop();
    await post('products', { kind: 'PRODUCT', name: 'REFRIGERANTE LATA' });
    expect((await send({}, 409)).message).toMatch('Já existe “REFRIGERANTE LATA”');
  });
});

describe('despesa', () => {
  interface Titles {
    payable: string;
    titles: { description: string; amount: string; dueDate: string; competenceDate: string }[];
  }

  it('à vista, sai da conta', async () => {
    const { get, send, expense, account } = await shop();
    const created = await send({ expense: expense({ when: 'NOW', accountId: account.id }) });
    expect(created.expense?.entryId).toBeTruthy();
    expect(await get('financial-entries?month=2025-02')).toMatchObject({
      expense: '120.50',
      entries: [{ description: 'Nota de compra 123', contact: { name: 'Atacado Fictício' } }],
    });
  });

  it('parcelada, cada parcela tem o vencimento e o valor da nota', async () => {
    const { get, send, expense } = await shop();
    const installments = [
      { dueDate: '2025-03-29', amount: '40.16' },
      { dueDate: '2025-03-01', amount: '40.17' },
      { dueDate: '2025-04-26', amount: '40.17' },
    ];
    const created = await send({ expense: expense({ when: 'SCHEDULE', installments }) });
    expect(created.expense?.titleId).toBeTruthy();
    const { payable, titles } = await get<Titles>('financial-titles');
    expect(payable).toBe('120.50');
    expect(titles).toMatchObject([
      { description: 'Nota de compra 123 (1/3)', amount: '40.17', dueDate: '2025-03-01' },
      { description: 'Nota de compra 123 (2/3)', amount: '40.16', dueDate: '2025-03-29' },
      { description: 'Nota de compra 123 (3/3)', amount: '40.17', dueDate: '2025-04-26' },
    ]);
    expect(titles[2]!.competenceDate).toBe('2025-02-01');
  });

  it('em uma parcela só, o título não leva número', async () => {
    const { get, send, expense } = await shop();
    const installments = [{ dueDate: '2025-03-01', amount: '120.50' }];
    await send({ expense: expense({ when: 'SCHEDULE', installments }) });
    expect((await get<Titles>('financial-titles')).titles).toMatchObject([
      { description: 'Nota de compra 123', amount: '120.50' },
    ]);
  });

  it('recusa parcelas ou despesa que não somam o total da nota', async () => {
    const { send, expense } = await shop();
    const installments = [{ dueDate: '2025-03-01', amount: '100' }];
    const wrong = await send({ expense: expense({ when: 'SCHEDULE', installments }) }, 400);
    expect(wrong.message).toBe('A soma das parcelas precisa ser igual ao valor da compra.');
    const other = expense(
      { when: 'LATER', dueDate: '2025-03-01', installments: 2 },
      { amount: '100' },
    );
    expect((await send({ expense: other }, 400)).message).toBe(
      'O valor da despesa precisa ser o total da nota.',
    );
  });
});

describe('pedido de compra', () => {
  it('a nota entrega o pedido, sem somar duas vezes, e desfazê-la o reabre', async () => {
    const { get, post, send, cancel } = await shop();
    const flour = await post('products', { kind: 'PRODUCT', name: 'Farinha', unit: 'KILOGRAM' });
    const order = await post('purchase-orders', {
      id: randomUUID(),
      items: [{ productId: flour.id, quantity: '5' }],
    });
    const items = [line({ quantity: '4', unitsEach: '1', product: { id: flour.id } })];
    const created = await send({ items, purchaseOrderId: order.id });
    expect(created.purchaseOrder).toEqual({ id: order.id, number: 1 });
    expect(await get(`purchase-orders/${order.id}`)).toMatchObject({
      status: 'RECEIVED',
      items: [{ receivedQuantity: '4' }],
      invoice: { id: created.id, number: '123' },
    });
    expect(await get(`products/${flour.id}`)).toMatchObject({ stock: '4', onOrder: '0' });
    await send({ accessKey: null, number: '9', items, purchaseOrderId: order.id }, 409);
    await cancel(created.id);
    expect(await get(`purchase-orders/${order.id}`)).toMatchObject({
      status: 'OPEN',
      items: [{ receivedQuantity: null }],
      invoice: null,
    });
    expect(await get(`products/${flour.id}`)).toMatchObject({ stock: '0', onOrder: '5' });
  });
});

describe('desfazer', () => {
  it('tira do estoque, cancela as parcelas e deixa importar de novo', async () => {
    const { get, send, expense, cancel, actions } = await shop();
    const installments = [
      { dueDate: '2025-03-01', amount: '60.25' },
      { dueDate: '2025-04-01', amount: '60.25' },
    ];
    const created = await send({ expense: expense({ when: 'SCHEDULE', installments }) });
    const undone = await cancel(created.id);
    expect(undone.cancelled).toBe(true);
    expect(await cancel(created.id)).toEqual(undone);
    expect(await get('financial-titles')).toMatchObject({ payable: '0.00' });
    const { id } = created.items[0]!.product!;
    expect(await get(`products/${id}`)).toMatchObject({ stock: '0' });
    expect((await actions()).at(-1)).toBe('PURCHASE_INVOICE_CANCELLED');
    // Os cadastros ficaram: a segunda vez já os escolhe.
    await send({
      supplier: { id: created.supplier.id },
      items: created.items.map(({ product }) => line({ product: { id: product!.id } })),
    });
  });

  it('estorna o que já foi pago à vista e recusa quando há parcela paga', async () => {
    const { get, post, send, expense, cancel, account } = await shop();
    const paid = await send({ expense: expense({ when: 'NOW', accountId: account.id }) });
    await cancel(paid.id);
    expect(await get('financial-entries?month=2025-02')).toMatchObject({ expense: '0.00' });
    const later = await send({
      ...{ accessKey: null, number: '200', items: [line({ product: null })] },
      expense: expense({ when: 'LATER', dueDate: '2025-03-01', installments: 2 }),
    });
    await post(`financial-titles/${later.expense!.titleId}/settlements`, {
      id: randomUUID(),
      accountId: account.id,
      amount: '10',
      paymentDate: '2025-03-01',
    });
    expect((await cancel(later.id, 409)).message).toMatch('parcela com pagamento');
    expect(await get(`purchase-invoices/${later.id}`)).toMatchObject({ cancelled: false });
  });
});
