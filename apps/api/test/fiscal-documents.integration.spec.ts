import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkDigit } from '../src/modules/fiscal/documents/access-key.ts';
import { addDays, todayInBrazil } from '../src/shared/time/civil-date.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

const CNPJ = '12ABC34501DE35';
const nfseKey = (number: number, cnpj = CNPJ) =>
  `431990012${cnpj}${String(number).padStart(13, '0')}25010000000019`;
const nfeKey = (number: number) => {
  const body = `432501${CNPJ}55001${String(number).padStart(9, '0')}100000123`;
  return body + checkDigit(body);
};

interface Document {
  id: string;
  message: string;
}

/** Empresa com um cliente identificado, outro não, um produto e um serviço. */
async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const send = async (
    verb: 'post' | 'put' | 'delete',
    path: string,
    body: object,
    status: number,
  ) => (await person.http[verb](`${base}/${path}`).send(body).expect(status)).body as Document;
  const post = (path: string, body: object, status = 201) => send('post', path, body, status);
  const put = (path: string, body: object, status = 200) => send('put', path, body, status);
  const discard = (id: string, status = 204) =>
    send('delete', `fiscal-documents/${id}`, {}, status);
  const get = async (path: string, status = 200) =>
    (await person.http.get(`${base}/${path}`).expect(status)).body as unknown;
  const ana = await post('contacts', { name: 'Ana Fictícia', document: '529.982.247-25' });
  const bia = await post('contacts', { name: 'Bia Fictícia' });
  const repair = await post('products', { kind: 'SERVICE', name: 'Conserto', price: '100' });
  const part = await post('products', { kind: 'PRODUCT', name: 'Peça', price: '20' });
  const data = (change: object = {}) => ({
    id: randomUUID() as string,
    kind: 'NFSE',
    contactId: ana.id,
    competenceDate: '2025-01-10',
    serviceCode: '14.01.01',
    discount: '10',
    notes: 'Garantia de 90 dias.',
    items: [
      { description: 'Conserto', productId: repair.id, quantity: '1.5', unitPrice: '100' },
      { description: 'Visita', quantity: '1', unitPrice: '50' },
    ],
    ...change,
  });
  const goods = (change: object = {}) =>
    data({
      kind: 'NFE',
      serviceCode: null,
      items: [{ description: 'Peça', productId: part.id, quantity: '2', unitPrice: '20' }],
      ...change,
    });
  const actions = () =>
    test.database.withTenant(tenantId, async (tx) =>
      (await tx.auditEvent.findMany({ where: { tenantId }, orderBy: { occurredAt: 'asc' } }))
        .map(({ action }) => action)
        .filter((action) => action.startsWith('FISCAL_DOCUMENT')),
    );
  return { person, tenantId, post, put, get, discard, ana, bia, data, goods, actions };
}

describe('rascunho', () => {
  it('soma os itens, guarda o código sem pontos e não duplica', async () => {
    const me = await owner();
    const data = me.data();
    const document = await me.post('fiscal-documents', data);
    expect(document).toMatchObject({
      id: data.id,
      kind: 'NFSE',
      status: 'DRAFT',
      contact: { id: me.ana.id, name: 'Ana Fictícia', document: '52998224725' },
      serviceCode: '140101',
      discount: '10.00',
      items: [{ total: '150.00' }, { total: '50.00', productId: null }],
      total: '190.00',
      pending: [],
      number: null,
      accessKey: null,
      issuedOn: null,
    });
    expect(await me.post('fiscal-documents', data)).toEqual(document);
    await me.post('fiscal-documents', { ...data, notes: 'Outra' }, 409);
    expect(await me.get('fiscal-documents')).toEqual([document]);
    expect(await me.get(`fiscal-documents/${data.id}`)).toEqual(document);
    // Preparar a nota não mexe no Financeiro.
    expect(await me.get('financial-titles')).toMatchObject({ receivable: '0.00', titles: [] });
  });

  it('diz o que falta para emitir', async () => {
    const me = await owner();
    const { id, ...data } = me.data({ contactId: me.bia.id, serviceCode: '' });
    expect(await me.post('fiscal-documents', { id, ...data })).toMatchObject({
      pending: ['SERVICE_CODE', 'RECIPIENT_DOCUMENT'],
    });
    expect(
      await me.put(`fiscal-documents/${id}`, { ...data, contactId: null, serviceCode: '140101' }),
    ).toMatchObject({ pending: [], contact: null });
    expect(await me.post('fiscal-documents', me.goods({ contactId: null }))).toMatchObject({
      pending: ['RECIPIENT'],
    });
  });

  it('separa produtos de serviços e recusa dados inválidos', async () => {
    const me = await owner();
    const { items } = me.goods();
    const refused = async (body: object, message: RegExp) =>
      expect((await me.post('fiscal-documents', body, 400)).message).toMatch(message);
    await refused(me.data({ items }), /não leva produtos/);
    await refused(me.goods({ items: me.data().items }), /não leva serviços/);
    await refused(me.goods({ serviceCode: '140101' }), /só da nota de serviço/);
    await refused(me.data({ serviceCode: '14.01' }), /seis números/);
    await refused(me.data({ discount: '200' }), /maior que zero/);
    await refused(me.data({ competenceDate: addDays(todayInBrazil(), 1) }), /até hoje/);
    await me.post('fiscal-documents', me.data({ contactId: randomUUID() }), 404);
    expect(await me.get('fiscal-documents')).toEqual([]);
  });

  it('descartado some e não volta', async () => {
    const me = await owner();
    const { id, ...data } = me.data();
    await me.post('fiscal-documents', { id, ...data });
    await me.discard(id);
    await me.discard(id);
    expect(await me.get('fiscal-documents')).toEqual([]);
    await me.get(`fiscal-documents/${id}`, 404);
    await me.put(`fiscal-documents/${id}`, data, 404);
    expect(await me.actions()).toEqual(['FISCAL_DOCUMENT_CREATED', 'FISCAL_DOCUMENT_DISCARDED']);
  });

  it('só vem de um orçamento que virou venda', async () => {
    const me = await owner();
    const quote = await me.post('quotes', {
      id: randomUUID(),
      contactId: me.ana.id,
      issueDate: '2025-01-10',
      items: [{ description: 'Conserto', quantity: '1', unitPrice: '100' }],
    });
    await me.post('fiscal-documents', me.data({ quoteId: quote.id }), 409);
    const category = await me.post('financial-categories', { name: 'Vendas', kind: 'INCOME' });
    await me.post(
      `quotes/${quote.id}/approval`,
      {
        id: randomUUID(),
        categoryId: category.id,
        saleDate: '2025-01-10',
        payment: { when: 'LATER', dueDate: '2025-02-10', installments: 1 },
      },
      200,
    );
    expect(await me.post('fiscal-documents', me.data({ quoteId: quote.id }))).toMatchObject({
      quoteId: quote.id,
    });
  });
});

describe('nota emitida', () => {
  it('guarda a chave, lê o número e não muda mais', async () => {
    const me = await owner();
    const { id, ...data } = me.data();
    await me.post('fiscal-documents', { id, ...data });
    const issue = { accessKey: ` NFS${nfseKey(42).toLowerCase()} `, issuedOn: '2025-01-12' };
    const issued = await me.put(`fiscal-documents/${id}/issue`, issue);
    expect(issued).toMatchObject({
      status: 'ISSUED',
      number: '42',
      accessKey: nfseKey(42),
      issuedOn: '2025-01-12',
    });
    expect(await me.put(`fiscal-documents/${id}/issue`, issue)).toEqual(issued);
    await me.put(`fiscal-documents/${id}`, { ...data, notes: 'Outra' }, 409);
    await me.discard(id, 409);
    // Chave copiada errado: registrar de novo corrige.
    expect(
      await me.put(`fiscal-documents/${id}/issue`, { ...issue, accessKey: nfseKey(43) }),
    ).toMatchObject({ number: '43' });
    expect(await me.actions()).toEqual([
      'FISCAL_DOCUMENT_CREATED',
      'FISCAL_DOCUMENT_ISSUED',
      'FISCAL_DOCUMENT_ISSUED',
    ]);
  });

  it('recusa chave de outro tipo, de outro CNPJ, de outro mês ou repetida', async () => {
    const me = await owner();
    const { id } = await me.post('fiscal-documents', me.data());
    const refused = async (accessKey: string, message: RegExp, status = 400, target = id) => {
      const body = { accessKey, issuedOn: '2025-01-12' };
      const path = `fiscal-documents/${target}/issue`;
      expect((await me.put(path, body, status)).message).toMatch(message);
    };
    await refused(nfeKey(1), /deste tipo/);
    await refused(nfseKey(1, '11222333000181'), /outro CNPJ/);
    await refused(nfseKey(1).replace('2501', '2502'), /02\/2025/);
    await me.put(`fiscal-documents/${id}/issue`, {
      accessKey: nfseKey(1),
      issuedOn: '2025-01-12',
    });
    const other = await me.post('fiscal-documents', me.data());
    await refused(nfseKey(1), /já está registrada/, 409, other.id);
    const goods = await me.post('fiscal-documents', me.goods());
    expect(
      await me.put(`fiscal-documents/${goods.id}/issue`, {
        accessKey: nfeKey(7),
        issuedOn: '2025-01-12',
      }),
    ).toMatchObject({ number: '7' });
  });

  it('registra o cancelamento e o desfaz', async () => {
    const me = await owner();
    const { id } = await me.post('fiscal-documents', me.data());
    const path = `fiscal-documents/${id}/cancellation`;
    await me.put(path, { cancelledOn: '2025-01-13' }, 409);
    const issue = { accessKey: nfseKey(5), issuedOn: '2025-01-12' };
    await me.put(`fiscal-documents/${id}/issue`, issue);
    await me.put(path, { cancelledOn: '2025-01-11' }, 400);
    expect(await me.put(path, { cancelledOn: '2025-01-13' })).toMatchObject({
      status: 'CANCELLED',
      cancelledOn: '2025-01-13',
    });
    await me.put(`fiscal-documents/${id}/issue`, { ...issue, accessKey: nfseKey(6) }, 409);
    expect(await me.put(path, { cancelledOn: null })).toMatchObject({ status: 'ISSUED' });
  });
});
