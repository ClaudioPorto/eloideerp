import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setPlatformAdmin } from '../scripts/lib/platform-admin.ts';
import { admin, asOperator, createPlan, notify, subscribe } from './billing.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;
let operator: Person;

beforeAll(async () => {
  test = await startTestApp();
  operator = await admin(test);
});
afterAll(() => test.app.close());

async function customer() {
  const person = await new Person(test).join();
  return { person, ...(await person.registerCompany()) };
}

const details = async (tenantId: string) =>
  (await operator.http.get(`/v1/admin/customers/${tenantId}`).expect(200)).body as {
    license: object | null;
    contracts: object[];
  } & Record<string, unknown>;

const setLicense = (tenantId: string, body: object) =>
  operator.http.put(`/v1/admin/customers/${tenantId}/license`).send(body);

describe('acesso', () => {
  it('só entra quem recebeu a permissão, e ela pode ser tirada', async () => {
    const { person } = await customer();
    const isAdmin = async () => (await person.http.get('/v1/me')).body.isPlatformAdmin as boolean;
    await new Person(test).http.get('/v1/admin/customers').expect(401);
    expect(await isAdmin()).toBe(false);
    await person.http.get('/v1/admin/customers').expect(403);

    await asOperator((client) => setPlatformAdmin(client, person.email, true));
    expect(await isAdmin()).toBe(true);
    await person.http.get('/v1/admin/customers').expect(200);

    await asOperator((client) => setPlatformAdmin(client, person.email, false));
    await person.http.get('/v1/admin/customers').expect(403);
  });

  it('a API não consegue dar a permissão a ninguém', async () => {
    const { person } = await customer();
    await expect(
      test.database.operation.platformAdmin.create({ data: { userId: await person.userId() } }),
    ).rejects.toThrow(/permission denied/);
  });

  it('o banco só mostra os clientes a quem administra, e nunca o que eles registram', async () => {
    const { person, companyId, tenantId } = await customer();
    await person.registerFinancials(companyId);
    const stranger = await person.userId();
    const read = (userId: string) =>
      test.database.withPlatformAdmin(userId, async (tx) => ({
        tenants: await tx.tenant.count({ where: { id: tenantId } }),
        entries: await tx.financialEntry.count(),
        accounts: await tx.financialAccount.count(),
        people: await tx.person.count(),
        audits: await tx.auditEvent.count(),
      }));
    const nothing = { entries: 0, accounts: 0, people: 0, audits: 0 };
    expect(await read(await operator.userId())).toEqual({ tenants: 1, ...nothing });
    expect(await read(stranger)).toEqual({ tenants: 0, ...nothing });
  });

  it('administrar não abre as rotas de negócio de um cliente', async () => {
    const { companyId } = await customer();
    await operator.http.get(`/v1/companies/${companyId}/financial-accounts`).expect(403);
  });
});

describe('clientes', () => {
  it('lista o cadastro, a licença e a assinatura de cada um', async () => {
    const [trial, payer] = [await customer(), await customer()];
    await subscribe(test, payer.person);
    const { body } = await operator.http.get('/v1/admin/customers').expect(200);
    const find = (id: string) => (body as { id: string }[]).find((item) => item.id === id);
    expect(find(trial.tenantId)).toEqual({
      id: trial.tenantId,
      createdAt: expect.any(String),
      owner: { name: trial.person.name, email: trial.person.email },
      company: { legalName: 'Empresa Fictícia', tradeName: null, cnpj: '12ABC34501DE35' },
      license: {
        origin: 'INITIAL',
        capabilities: ['COMPANY', 'FINANCIAL', 'FISCAL'],
        validFrom: expect.any(String),
        validTo: expect.any(String),
      },
      subscription: null,
      deletionRequestedAt: null,
    });
    expect(find(payer.tenantId)).toMatchObject({
      license: { origin: 'SUBSCRIPTION', capabilities: ['COMPANY', 'FINANCIAL'] },
      subscription: { plan: 'Plano Fictício', status: 'ACTIVE', price: '49.90' },
    });
  });

  it('define a licença, com prazo, e encerra; tudo fica no histórico e na auditoria', async () => {
    const { person, companyId, tenantId } = await customer();
    await setLicense(tenantId, { capabilities: ['FISCAL'], lastDay: '2090-12-31' }).expect(204);
    await person.http.get(`/v1/companies/${companyId}/financial-accounts`).expect(403);
    expect((await details(tenantId)).license).toMatchObject({
      origin: 'MANUAL',
      capabilities: ['COMPANY', 'FISCAL'],
      validTo: '2091-01-01T03:00:00.000Z',
    });

    await operator.http.delete(`/v1/admin/customers/${tenantId}/license`).expect(204);
    await person.http.get('/v1/companies').expect(403);
    const { license, contracts } = await details(tenantId);
    expect(license).toBeNull();
    expect(contracts).toEqual([
      expect.objectContaining({ capabilities: ['COMPANY', 'FISCAL'], plan: null }),
    ]);

    await setLicense(tenantId, { capabilities: ['FINANCIAL'], lastDay: null }).expect(204);
    await person.http.get('/v1/companies').expect(200);

    const userId = await operator.userId();
    const events = await test.database.withTenant(tenantId, (tx) =>
      tx.auditEvent.findMany({
        where: { userId },
        orderBy: { occurredAt: 'asc' },
      }),
    );
    expect(events.map(({ action }) => action)).toEqual([
      'LICENSE_CHANGED',
      'LICENSE_ENDED',
      'LICENSE_CHANGED',
    ]);
  });

  it('não muda à mão a licença de quem tem assinatura', async () => {
    const { person, tenantId } = await customer();
    const { snapshot } = await subscribe(test, person);
    await setLicense(tenantId, { capabilities: [], lastDay: null }).expect(409);
    await operator.http.delete(`/v1/admin/customers/${tenantId}/license`).expect(409);
    test.payments.subscriptions.set(snapshot.id, { ...snapshot, status: 'CANCELED' });
    await notify(test, snapshot.id).expect(204);
    await setLicense(tenantId, { capabilities: [], lastDay: null }).expect(204);
  });

  it('lê de novo a assinatura quando um aviso se perdeu', async () => {
    const { person, tenantId } = await customer();
    const sync = () =>
      operator.http.post(`/v1/admin/customers/${tenantId}/subscription/sync`).send();
    await sync().expect(404);
    const { snapshot } = await subscribe(test, person);
    test.payments.subscriptions.set(snapshot.id, { ...snapshot, status: 'CANCELED' });
    await sync().expect(204);
    expect((await details(tenantId)).license).toBeNull();
  });

  it.each([
    [{ capabilities: ['ESTOQUE'], lastDay: null }, 'recursos'],
    [{ capabilities: [], lastDay: '2020-01-01' }, 'já passou'],
    [{ capabilities: [], lastDay: '31/12/2090' }, 'último dia'],
    [{ capabilities: [] }, 'último dia'],
  ])('recusa a licença %j', async (body, message) => {
    const { tenantId } = await customer();
    const response = await setLicense(tenantId, body).expect(400);
    expect(response.body.message).toContain(message);
  });

  it('responde 404 para cliente que não existe', async () => {
    const id = randomUUID();
    await operator.http.get(`/v1/admin/customers/${id}`).expect(404);
    await setLicense(id, { capabilities: [], lastDay: null }).expect(404);
    await operator.http.delete(`/v1/admin/customers/${id}/license`).expect(404);
  });
});

describe('planos', () => {
  it('cria uma vez só, muda nome e preço e tira de venda', async () => {
    const id = randomUUID();
    expect(await createPlan(operator, { id })).toBe(id);
    expect(await createPlan(operator, { id })).toBe(id);
    const path = `/v1/admin/plans/${id}`;
    const { body } = await operator.http
      .patch(path)
      .send({ name: 'Plano Novo', price: '59.90' })
      .expect(200);
    expect(body).toEqual({
      id,
      name: 'Plano Novo',
      capabilities: ['COMPANY', 'FINANCIAL'],
      price: '59.90',
      interval: 'MONTH',
      archived: false,
    });
    await operator.http.patch(path).send({ archived: true }).expect(200);
    expect(test.payments.products.get(`prod_${id}`)).toEqual({ name: 'Plano Novo', active: false });
    const list = await operator.http.get('/v1/admin/plans').expect(200);
    expect(list.body).toContainEqual({ ...body, archived: true });
  });

  it('muda o teste grátis só para os próximos cadastros', async () => {
    const path = '/v1/admin/plans/trial';
    const before = await customer();
    const validTo = async (tenantId: string) =>
      ((await details(tenantId)).license as { validTo: string | null }).validTo;
    const original = await validTo(before.tenantId);
    expect((await operator.http.get(path).expect(200)).body).toEqual({ days: 90 });
    try {
      await operator.http.put(path).send({ days: null }).expect(204);
      expect(await validTo((await customer()).tenantId)).toBeNull();
      expect(await validTo(before.tenantId)).toBe(original);
      for (const days of [0, 366, 1.5, '30']) {
        await operator.http.put(path).send({ days }).expect(400);
      }
    } finally {
      await operator.http.put(path).send({ days: 90 }).expect(204);
    }
  });

  it('o preço novo não muda o que um cliente já paga', async () => {
    const { person, tenantId } = await customer();
    const { planId } = await subscribe(test, person);
    await operator.http.patch(`/v1/admin/plans/${planId}`).send({ price: '99.90' }).expect(200);
    expect(await details(tenantId)).toMatchObject({ subscription: { price: '49.90' } });
  });

  it.each([
    { name: '' },
    { price: '0' },
    { price: '10.999' },
    { price: 49.9 },
    { price: '100000' },
    { interval: 'WEEK' },
    { capabilities: ['ESTOQUE'] },
  ])('recusa %j', async (change) => {
    await operator.http
      .post('/v1/admin/plans')
      .send({
        id: randomUUID(),
        name: 'Plano',
        capabilities: [],
        price: '10',
        interval: 'MONTH',
        ...change,
      })
      .expect(400);
  });
});
