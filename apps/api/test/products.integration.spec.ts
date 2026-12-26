import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { ProductUnit } from '../src/generated/prisma/enums.ts';
import { AuditService } from '../src/modules/platform/index.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Product {
  id: string;
  kind: string;
  forSale: boolean;
  name: string;
  price: string | null;
  archived: boolean;
}

async function owner() {
  const person = await new Person(test).join();
  return { person, ...(await person.registerCompany()) };
}
type Owner = Awaited<ReturnType<typeof owner>>;

const url = ({ companyId }: Owner, path = '') => `/v1/companies/${companyId}/products${path}`;

const create = (target: Owner, data: object = {}) =>
  target.person.http.post(url(target)).send({ kind: 'PRODUCT', name: 'Bolo', ...data });

const created = async (target: Owner, data?: object) =>
  (await create(target, data).expect(201)).body as Product;

const change = (target: Owner, id: string, data: object) =>
  target.person.http.patch(url(target, `/${id}`)).send(data);

const list = async (target: Owner) =>
  (await target.person.http.get(url(target)).expect(200)).body as Product[];

const actions = (tenantId: string) =>
  test.database.withTenant(tenantId, async (tx) =>
    (await tx.auditEvent.findMany({ orderBy: { occurredAt: 'asc' } }))
      .map(({ action }) => action)
      .filter((action) => action.startsWith('PRODUCT')),
  );

it('cadastra produto e serviço, com ou sem preço, em ordem alfabética', async () => {
  const target = await owner();
  expect(await created(target, { kind: 'SERVICE', name: ' Entrega ' })).toMatchObject({
    kind: 'SERVICE',
    name: 'Entrega',
    price: null,
    archived: false,
  });
  expect(await created(target, { price: '45.9' })).toMatchObject({
    kind: 'PRODUCT',
    price: '45.90',
  });
  expect((await list(target)).map(({ name }) => name)).toEqual(['Bolo', 'Entrega']);
});

it('é vendido até a pessoa dizer que não, e isso muda sem mexer no resto', async () => {
  const target = await owner();
  const { id, forSale } = await created(target);
  expect(forSale).toBe(true);
  const { body } = await change(target, id, { forSale: false }).expect(200);
  expect(body).toMatchObject({ kind: 'PRODUCT', name: 'Bolo', forSale: false });
  // Quem não conhece a marca não a apaga.
  expect((await change(target, id, { name: 'Massa' }).expect(200)).body.forSale).toBe(false);
});

it('o ingrediente do app antigo vira um produto que não é vendido', async () => {
  const target = await owner();
  const flour = { kind: 'INGREDIENT', name: 'Farinha' };
  const { id, ...saved } = await created(target, flour);
  expect(saved).toMatchObject({ kind: 'PRODUCT', forSale: false });
  await change(target, id, { forSale: true }).expect(200);
  expect((await change(target, id, flour).expect(200)).body).toMatchObject({
    kind: 'PRODUCT',
    forSale: false,
  });
});

it('aceita todas as unidades de medida, em produto e em serviço', async () => {
  const target = await owner();
  for (const unit of Object.values(ProductUnit)) {
    const kind = ['HOUR', 'DAY', 'KILOMETER'].includes(unit) ? 'SERVICE' : 'PRODUCT';
    expect(await created(target, { kind, unit, name: `Item ${unit}` })).toMatchObject({ unit });
  }
  await create(target, { unit: 'ACRE' }).expect(400);
});

it('só o que se conta inteiro tem conteúdo, e só o que se pesa, o peso do litro', async () => {
  const target = await owner();
  const content = { quantity: '1.5', unit: 'LITER' };
  const bottle = await created(target, { name: 'Suco', unit: 'BOTTLE', content });
  expect(bottle).toMatchObject({ content });
  expect((await change(target, bottle.id, { unit: 'DOZEN' }).expect(200)).body).toMatchObject({
    content: null,
  });
  expect(await created(target, { unit: 'GRAM', literWeight: '1.03' })).toMatchObject({
    literWeight: '1.03',
  });
  await create(target, { name: 'Ovo', unit: 'DOZEN', content }).expect(400);
  await create(target, { name: 'Par', unit: 'PAIR', literWeight: '1' }).expect(400);
});

it('muda só o que veio, e repetir o pedido não muda nada', async () => {
  const target = await owner();
  const { id } = await created(target, { price: '45.90' });
  expect((await change(target, id, { price: '50' }).expect(200)).body).toMatchObject({
    name: 'Bolo',
    price: '50.00',
  });
  await change(target, id, { kind: 'PRODUCT', name: 'Bolo', price: '50.0' }).expect(200);
  await change(target, id, { archived: true }).expect(200);
  await change(target, id, { archived: false }).expect(200);
  expect((await change(target, id, { price: null }).expect(200)).body).toMatchObject({
    price: null,
  });
  await change(target, id, { price: null }).expect(200);
  expect(await actions(target.tenantId)).toEqual([
    'PRODUCT_CREATED',
    'PRODUCT_CHANGED',
    'PRODUCT_ARCHIVED',
    'PRODUCT_RESTORED',
    'PRODUCT_CHANGED',
  ]);
});

it('não repete o nome entre os ativos', async () => {
  const target = await owner();
  const { id } = await created(target);
  await create(target, { name: 'BOLO', kind: 'SERVICE' }).expect(409);
  await change(target, id, { archived: true }).expect(200);
  await created(target);
  await change(target, id, { archived: false }).expect(409);
});

it('com o identificador de quem envia, repetir o pedido não duplica nem desfaz edição', async () => {
  const target = await owner();
  const id = randomUUID();
  const answers = await Promise.all([create(target, { id }), create(target, { id })]);
  expect(answers.map(({ status }) => status)).toEqual([201, 201]);
  await change(target, id, { price: '10' }).expect(200);
  expect(await created(target, { id })).toMatchObject({ id, price: '10.00' });
  expect(await list(target)).toHaveLength(1);
});

it.each([
  [{ kind: 'OTHER' }],
  [{ forSale: 'sim' }],
  [{ name: ' ' }],
  [{ name: 'a'.repeat(141) }],
  [{ price: '-1' }],
  [{ price: '1.234' }],
  [{ price: 10 }],
  [{ id: 'abc' }],
])('recusa %j', async (invalid) => {
  const target = await owner();
  await create(target, invalid).expect(400);
  const { id } = await created(target);
  await change(target, id, invalid).expect(400);
  await change(target, id, {}).expect(400);
  expect(await list(target)).toMatchObject([{ name: 'Bolo', price: null }]);
});

it('mudar o preço não muda o orçamento já feito', async () => {
  const target = await owner();
  const { quoteId, productId } = await target.person.registerFinancials(target.companyId);
  const quote = () =>
    target.person.http.get(`/v1/companies/${target.companyId}/quotes/${quoteId}`).expect(200);
  const before = (await quote()).body as object;
  await change(target, productId, { name: 'Bolo novo', price: '99' }).expect(200);
  expect((await quote()).body).toEqual(before);
});

it('membro sem permissão não lê nem muda', async () => {
  const target = await owner();
  const { id } = await created(target);
  const member = await new Person(test).join();
  await member.ownTenant('MEMBER', target.tenantId);
  const guest = { ...target, person: member };
  await member.http.get(url(target)).expect(403);
  await create(guest).expect(403);
  await change(guest, id, { archived: true }).expect(403);
});

it('sem o registro de auditoria, nada é gravado', async () => {
  const target = await owner();
  const { id } = await created(target);
  const audit = test.app.get(AuditService, { strict: false });
  const record = vi.spyOn(audit, 'record').mockRejectedValue(new Error('falha simulada'));
  await create(target, { name: 'Novo' }).expect(500);
  await change(target, id, { archived: true }).expect(500);
  record.mockRestore();
  expect(await list(target)).toMatchObject([{ id, archived: false }]);
});

it('o banco recusa exclusão e troca de empresa', async () => {
  const target = await owner();
  await created(target);
  for (const sql of ['DELETE FROM product', 'UPDATE product SET company_id = id']) {
    await expect(
      test.database.withTenant(target.tenantId, (tx) => tx.$executeRawUnsafe(sql)),
    ).rejects.toThrow(/permission/);
  }
});
