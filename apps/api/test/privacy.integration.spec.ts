import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setContract } from '../scripts/lib/contract.ts';
import { openDeletionRequests } from '../scripts/lib/deletion-requests.ts';
import { EXPORTED_TABLES } from '../src/modules/privacy/exported-tables.ts';
import { PASSWORD, Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';
import { testConfig } from './test-config.ts';

testConfig();
const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const adminUrl = new URL(process.env.ADMIN_DATABASE_URL!);
adminUrl.pathname = new URL(process.env.MIGRATION_DATABASE_URL!).pathname;
const admin = new Client({ connectionString: adminUrl.href });
let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
  await Promise.all([owner.connect(), admin.connect()]);
});
afterAll(async () => {
  await Promise.all([owner.end(), admin.end()]);
  await test.app.close();
});

interface Export {
  account: { email: string; memberships: object[]; sessions: object[] };
  customers: Record<string, { description: string; rows: Record<string, unknown>[] }>[];
}

async function customer() {
  const person = await new Person(test).join();
  return { person, ...(await person.registerCompany()) };
}

const download = (person: Person) => person.http.post('/v1/data-export').expect(200);
const exported = async (person: Person) => (await download(person)).body as Export;
const events = async (tenantId: string) => {
  const rows = await test.database.withTenant(tenantId, (tx) =>
    tx.auditEvent.findMany({ orderBy: { occurredAt: 'asc' } }),
  );
  return rows.map(({ action }) => action).filter((action) => action !== 'COMPANY_REGISTERED');
};

/** Encerra o contrato: nenhum recurso continua valendo. */
async function loseAccess(person: Person, tenantId: string) {
  await setContract(owner, { email: person.email, resources: [], until: '2090-12-31' });
  await owner.query('BEGIN');
  await owner.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
  await owner.query('UPDATE tenant_entitlement SET valid_to = now() WHERE valid_to > now()');
  await owner.query('COMMIT');
  await person.http.get('/v1/companies').expect(403);
}

describe('cópia dos dados', () => {
  it('inclui toda tabela de negócio que existe no banco', async () => {
    const { rows } = await owner.query<{ name: string }>(
      `SELECT relname AS name FROM pg_class
        WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
          AND relname <> '_prisma_migrations'`,
    );
    expect(Object.keys(EXPORTED_TABLES).sort()).toEqual(rows.map(({ name }) => name).sort());
  });

  it('entrega a conta e os dados da empresa, com os valores exatos', async () => {
    const { person, companyId, tenantId } = await customer();
    const { entryId } = await person.registerFinancials(companyId);
    const response = await download(person);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.headers['content-disposition']).toMatch(
      /^attachment; filename="eloideerp-dados-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    const { account, customers } = response.body as Export;
    expect(account).toMatchObject({
      email: person.email,
      memberships: [{ tenantId, role: 'OWNER' }],
      sessions: [{ ipAddress: person.ip }],
    });
    expect(customers).toHaveLength(1);
    const [data] = customers;
    expect(Object.keys(data!)).toEqual(Object.keys(EXPORTED_TABLES));
    expect(data!.company!.rows).toMatchObject([{ id: companyId, legal_name: 'Empresa Fictícia' }]);
    expect(data!.establishment!.rows).toMatchObject([{ cnpj: '12ABC34501DE35' }]);
    expect(data!.financial_entry!.rows).toContainEqual(
      expect.objectContaining({ id: entryId, amount: 100, competence_date: '2025-01-10' }),
    );
    // O arquivo guarda os centavos como estão no banco.
    expect(response.text).toContain('"amount":100.00');
    expect(data!.audit_event!.rows).toContainEqual(
      expect.objectContaining({ action: 'DATA_EXPORTED', subject_id: tenantId }),
    );
  });

  it('não leva senha, token nem dados de outro cliente', async () => {
    const [{ person }, other] = [await customer(), await customer()];
    const { text } = await download(person);
    const account = await test.database.identity.account.findFirst({
      where: { userId: await person.userId() },
    });
    const [session] = await test.database.identity.session.findMany({
      where: { userId: await person.userId() },
    });
    for (const secret of [account!.password!, session!.token, PASSWORD]) {
      expect(secret).toBeTruthy();
      expect(text).not.toContain(secret);
    }
    for (const foreign of [other.tenantId, other.companyId, other.person.email]) {
      expect(text).not.toContain(foreign);
    }
  });

  it('funciona sem contrato e também para quem ainda não cadastrou a empresa', async () => {
    const { person, tenantId } = await customer();
    await loseAccess(person, tenantId);
    expect((await exported(person)).customers).toHaveLength(1);

    const newcomer = await new Person(test).join();
    expect(await exported(newcomer)).toMatchObject({
      account: { email: newcomer.email, memberships: [] },
      customers: [],
    });
  });

  it('quem não é dono recebe só os próprios dados', async () => {
    const { tenantId } = await customer();
    const member = await new Person(test).join();
    await member.ownTenant('MEMBER', tenantId);
    const { account, customers } = await exported(member);
    expect(account.memberships).toEqual([{ tenantId, role: 'MEMBER' }]);
    expect(customers).toEqual([]);
    expect(await events(tenantId)).toEqual([]);
  });

  it('exige sessão', () => new Person(test).http.post('/v1/data-export').expect(401));
});

describe('pedido de exclusão', () => {
  const PATH = '/v1/deletion-request';
  const current = async (person: Person) =>
    (await person.http.get(PATH).expect(200)).body as { requestedAt: string | null };

  it('fica registrado uma vez, não apaga nada e pode ser desfeito', async () => {
    const { person, tenantId } = await customer();
    expect(await current(person)).toEqual({ requestedAt: null });

    await person.http.put(PATH).expect(204);
    const first = await current(person);
    expect(first).toEqual({ requestedAt: expect.any(String) });
    await person.http.put(PATH).expect(204);
    expect(await current(person)).toEqual(first);
    await person.http.get('/v1/companies').expect(200);

    await person.http.delete(PATH).expect(204);
    expect(await current(person)).toEqual({ requestedAt: null });
    await person.http.delete(PATH).expect(204);
    expect(await events(tenantId)).toEqual(['DELETION_REQUESTED', 'DELETION_REQUEST_CANCELLED']);

    await person.http.put(PATH).expect(204);
    const history = await test.database.withTenant(tenantId, (tx) => tx.deletionRequest.count());
    expect(history).toBe(2);
  });

  it('dois envios ao mesmo tempo criam um pedido só', async () => {
    const { person, tenantId } = await customer();
    const sent = await Promise.all([1, 2, 3].map(() => person.http.put(PATH)));
    expect(sent.map(({ status }) => status)).toEqual([204, 204, 204]);
    expect(await events(tenantId)).toEqual(['DELETION_REQUESTED']);
  });

  it('funciona sem contrato', async () => {
    const { person, tenantId } = await customer();
    await loseAccess(person, tenantId);
    await person.http.put(PATH).expect(204);
    expect(await current(person)).toEqual({ requestedAt: expect.any(String) });
  });

  it('é só do dono, e um cliente não vê nem desfaz o pedido do outro', async () => {
    const [{ person, tenantId }, other] = [await customer(), await customer()];
    await person.http.put(PATH).expect(204);
    expect(await current(other.person)).toEqual({ requestedAt: null });
    await other.person.http.delete(PATH).expect(204);
    expect(await current(person)).toEqual({ requestedAt: expect.any(String) });

    const member = await new Person(test).join();
    await member.ownTenant('MEMBER', tenantId);
    for (const method of ['get', 'put', 'delete'] as const) {
      const { body } = await member.http[method](PATH).expect(403);
      expect(body.code).toBe('PERMISSION_DENIED');
    }
  });

  it('a API não apaga o pedido nem muda quem pediu', async () => {
    const { person, tenantId } = await customer();
    await person.http.put(PATH).expect(204);
    for (const sql of [
      'DELETE FROM deletion_request',
      'UPDATE deletion_request SET requested_at = now()',
    ]) {
      await expect(
        test.database.withTenant(tenantId, (tx) => tx.$executeRawUnsafe(sql)),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it('aparece na lista de quem opera o sistema até ser desfeito', async () => {
    const { person } = await customer();
    const listed = async () =>
      (await openDeletionRequests(admin)).filter(({ email }) => email === person.email);
    await person.http.put(PATH).expect(204);
    expect(await listed()).toEqual([
      { email: person.email, name: person.name, requestedAt: expect.any(Date) },
    ]);
    await person.http.delete(PATH).expect(204);
    expect(await listed()).toEqual([]);
    // O papel que obedece ao RLS recebe um erro, e não uma lista vazia que pareceria certa.
    await expect(openDeletionRequests(owner)).rejects.toThrow(/row-level security/);
    await owner.query('RESET row_security');
  });
});
