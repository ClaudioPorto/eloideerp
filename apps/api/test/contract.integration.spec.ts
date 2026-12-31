import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type ContractRequest, setContract } from '../scripts/lib/contract.ts';
import { DatabaseService } from '../src/shared/database/database.service.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';
import { testConfig } from './test-config.ts';

testConfig();
const operator = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
  await operator.connect();
});
afterAll(async () => {
  await operator.end();
  await test.app.close();
});

const contract = (person: Person, request: Omit<ContractRequest, 'email'>) =>
  setContract(operator, { email: person.email, ...request });

async function customer() {
  const person = await new Person(test).join();
  return { person, ...(await person.registerCompany()) };
}

const summary = async (person: Person) =>
  (await person.http.get('/v1/contract').expect(200)).body as unknown;

/** Faz o prazo do contrato e dos direitos acabar agora. */
const expire = (tenantId: string) =>
  asTenant(tenantId, async () => {
    await operator.query('UPDATE contract SET valid_to = now() WHERE ended_at IS NULL');
    await operator.query('UPDATE tenant_entitlement SET valid_to = now() WHERE valid_to > now()');
  });

async function asTenant(tenantId: string, work: () => Promise<void>) {
  await operator.query('BEGIN');
  await operator.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
  await work();
  await operator.query('COMMIT');
}

describe('consulta', () => {
  it('quem acabou de cadastrar a empresa tem o direito inicial, sem contrato', async () => {
    const { person } = await customer();
    expect(await summary(person)).toEqual({
      capabilities: ['COMPANY', 'FINANCIAL', 'FISCAL'],
      contract: null,
      trialEndsAt: expect.any(String),
    });
  });

  it('exige sessão e vínculo', async () => {
    await new Person(test).http.get('/v1/contract').expect(401);
    const person = await new Person(test).join();
    const { body } = await person.http.get('/v1/contract').expect(403);
    expect(body.code).toBe('NO_SCOPE');
  });

  it('um cliente não vê o contrato do outro', async () => {
    const [first, second] = [await customer(), await customer()];
    await contract(first.person, { resources: [], until: '2090-12-31' });
    expect(await summary(second.person)).toMatchObject({ contract: null });
  });
});

describe('contrato', () => {
  it('concede só o que foi contratado, e a API nega o resto', async () => {
    const { person, companyId } = await customer();
    const accounts = `/v1/companies/${companyId}/financial-accounts`;
    const revenue = `/v1/companies/${companyId}/gross-revenue?year=2026`;
    await person.http.get(revenue).expect(200);

    await contract(person, { resources: ['financeiro'] });
    expect(await summary(person)).toEqual({
      capabilities: ['COMPANY', 'FINANCIAL'],
      contract: { validFrom: expect.any(String), validTo: null },
      trialEndsAt: null,
    });
    await person.http.get('/v1/companies').expect(200);
    await person.http.get(accounts).expect(200);
    const { body } = await person.http.get(revenue).expect(403);
    expect(body.code).toBe('NOT_ENTITLED');
  });

  it('vale até o fim do último dia, no horário de Brasília', async () => {
    const { person } = await customer();
    await contract(person, { resources: ['fiscal'], until: '2090-12-31' });
    expect(await summary(person)).toMatchObject({
      contract: { validTo: '2091-01-01T03:00:00.000Z' },
    });
  });

  it('depois do prazo, a API nega tudo, mas ainda informa a situação', async () => {
    const { person, tenantId } = await customer();
    await contract(person, { resources: ['financeiro'], until: '2090-12-31' });
    await expire(tenantId);
    const { body } = await person.http.get('/v1/companies').expect(403);
    expect(body.code).toBe('NOT_ENTITLED');
    expect(await summary(person)).toEqual({ capabilities: [], contract: null, trialEndsAt: null });
  });

  it('um contrato novo encerra o anterior, devolve o acesso e guarda o histórico', async () => {
    const { person, companyId, tenantId } = await customer();
    await contract(person, { resources: [], until: '2090-12-31' });
    await person.http.get(`/v1/companies/${companyId}/financial-accounts`).expect(403);
    await contract(person, { resources: ['financeiro', 'fiscal'] });
    await person.http.get(`/v1/companies/${companyId}/financial-accounts`).expect(200);

    const history = await test.app
      .get(DatabaseService)
      .withTenant(tenantId, (tx) => tx.contract.findMany({ orderBy: { validFrom: 'asc' } }));
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({ validTo: new Date('2091-01-01T03:00:00Z') });
    expect(history[0]!.endedAt).toEqual(history[1]!.validFrom);
    expect(history[1]).toMatchObject({ validTo: null, endedAt: null });
  });
});

describe('proteção', () => {
  it('a API não consegue criar nem mudar contratos', async () => {
    const { person, tenantId } = await customer();
    await contract(person, { resources: [] });
    const database = test.app.get(DatabaseService);
    for (const act of [
      () =>
        database.withTenant(tenantId, (tx) =>
          tx.contract.create({ data: { tenantId, id: randomUUID() } }),
        ),
      () =>
        database.withTenant(tenantId, (tx) => tx.contract.updateMany({ data: { validTo: null } })),
      () =>
        database.withTenant(tenantId, (tx) =>
          tx.tenantEntitlement.updateMany({ data: { validTo: null } }),
        ),
    ]) {
      await expect(act()).rejects.toThrow(/permission denied/);
    }
  });

  it('o banco recusa dois contratos ao mesmo tempo', async () => {
    const { person, tenantId } = await customer();
    await contract(person, { resources: [] });
    const overlap = asTenant(tenantId, async () => {
      await operator.query('INSERT INTO contract (tenant_id, id) VALUES ($1, $2)', [
        tenantId,
        randomUUID(),
      ]);
    });
    await expect(overlap).rejects.toMatchObject({ constraint: 'contract_no_overlap' });
    await operator.query('ROLLBACK');
  });

  it.each([
    [{ resources: ['estoque'] }, 'Recurso desconhecido: estoque'],
    [{ resources: ['toString'] }, 'Recurso desconhecido: toString'],
    [{ resources: [], until: '2020-01-01' }, 'já passou'],
    [{ resources: [], until: '31/12/2090' }, 'AAAA-MM-DD'],
    [{ resources: [], until: '2090-02-31' }, 'out of range'],
  ])('recusa %j e não muda nada', async (request, message) => {
    const { person } = await customer();
    const before = await summary(person);
    await expect(contract(person, request)).rejects.toThrow(message);
    expect(await summary(person)).toEqual(before);
  });

  it('recusa conta que não existe ou sem empresa', async () => {
    await expect(
      setContract(operator, { email: `${randomUUID()}@example.com`, resources: [] }),
    ).rejects.toThrow('Não há conta com este e-mail.');
    const person = await new Person(test).join();
    await expect(contract(person, { resources: [] })).rejects.toThrow('ainda não cadastrou');
  });
});
