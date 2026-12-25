import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBackup, type Manifest, readManifest, restoreBackup } from '../scripts/lib/backup.ts';
import { DatabaseService } from '../src/shared/database/database.service.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';
import { testConfig } from './test-config.ts';

const RESTORED = 'eloide_teste_restaurado';
const ADULTERATED = 'eloide_teste_adulterado';

const config = testConfig();
const directory = mkdtempSync(join(tmpdir(), 'eloide-backup-'));
const adminUrl = new URL(process.env.ADMIN_DATABASE_URL!);
const ownerUrl = new URL(process.env.MIGRATION_DATABASE_URL!);

const inDatabase = (url: URL, name: string): URL => {
  const copy = new URL(url.href);
  copy.pathname = `/${name}`;
  return copy;
};
const source = inDatabase(adminUrl, ownerUrl.pathname.slice(1));
const restore = (name: string, backup = directory) =>
  restoreBackup(inDatabase(adminUrl, name), inDatabase(ownerUrl, name), backup);

const admin = new Client({ connectionString: adminUrl.href });
let test: TestApp;
let owner: { companyId: string; tenantId: string };
let manifest: Manifest;

async function emptyDatabase(name: string): Promise<void> {
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${name} OWNER eloide_owner`);
  const client = new Client({ connectionString: inDatabase(adminUrl, name).href });
  await client.connect();
  await client.query('CREATE EXTENSION btree_gist');
  await client.end();
}

beforeAll(async () => {
  test = await startTestApp();
  await admin.connect();
  const person = await new Person(test).join();
  owner = await person.registerCompany();
  await person.http
    .post(`/v1/companies/${owner.companyId}/financial-accounts`)
    .send({ name: 'Conta', kind: 'CASH', openingBalance: '1234.56', openingDate: '2026-01-01' })
    .expect(201);
  manifest = await createBackup(source, directory);
  await emptyDatabase(RESTORED);
  await restore(RESTORED);
}, 60_000);

afterAll(async () => {
  for (const name of [RESTORED, ADULTERATED]) {
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  }
  await admin.end();
  await test.app.close();
  rmSync(directory, { recursive: true, force: true });
});

describe('backup', () => {
  it('confere todas as tabelas, menos as que têm credenciais temporárias', async () => {
    const client = new Client({ connectionString: source.href });
    await client.connect();
    const { rows } = await client.query<{ name: string }>(
      `SELECT format('%s.%s', schemaname, tablename) AS name FROM pg_tables
        WHERE schemaname NOT IN ('pg_catalog', 'information_schema')`,
    );
    await client.end();
    const missing = rows.map(({ name }) => name).filter((name) => !(name in manifest.tables));
    expect(missing.sort()).toEqual([
      'identity.rate_limit',
      'identity.session',
      'identity.verification',
    ]);
    expect(readManifest(directory)).toEqual(manifest);
  });
});

describe('banco restaurado', () => {
  let restored: DatabaseService;
  beforeAll(() => {
    const url = inDatabase(new URL(config.DATABASE_URL), RESTORED);
    restored = new DatabaseService({ ...config, DATABASE_URL: url.href });
  });
  afterAll(() => restored.onApplicationShutdown());

  it('mantém o saldo com o papel da API', async () => {
    const accounts = await restored.withTenant(owner.tenantId, (tx) =>
      tx.financialAccount.findMany(),
    );
    expect(accounts.map(({ openingBalance }) => openingBalance.toFixed(2))).toEqual(['1234.56']);
  });

  it('mantém o isolamento: outro cliente não enxerga nada', async () => {
    const accounts = await restored.withTenant(crypto.randomUUID(), (tx) =>
      tx.financialAccount.findMany(),
    );
    expect(accounts).toEqual([]);
  });

  it('tem as mesmas permissões e políticas do original', async () => {
    const security = async (name: string) => {
      const client = new Client({ connectionString: inDatabase(adminUrl, name).href });
      await client.connect();
      const { rows } = await client.query<Record<string, unknown>>(`
        SELECT format('%s.%s', n.nspname, c.relname) AS name, c.relrowsecurity, c.relforcerowsecurity,
               pg_get_userbyid(c.relowner) AS owner,
               ARRAY(SELECT acl::text FROM unnest(c.relacl) acl ORDER BY 1) AS acl,
               ARRAY(SELECT concat_ws(' ', p.polname, p.polcmd, p.polroles::regrole[],
                                      pg_get_expr(p.polqual, c.oid), pg_get_expr(p.polwithcheck, c.oid))
                       FROM pg_policy p WHERE p.polrelid = c.oid ORDER BY 1) AS policies
          FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname IN ('public', 'identity', 'catalog', 'operation') AND c.relkind = 'r'
         ORDER BY 1`);
      await client.end();
      return rows;
    };
    const original = await security(source.pathname.slice(1));
    expect(original.length).toBeGreaterThan(10);
    expect(await security(RESTORED)).toEqual(original);
  });
});

describe('restauração recusada', () => {
  it('em um banco que já tem tabelas', async () => {
    await expect(restore(RESTORED)).rejects.toThrow('já tem tabelas');
  });

  it('se os dados não conferem com o backup', async () => {
    const adulterated = structuredClone(manifest);
    adulterated.tables['public.company']!.rows += 1;
    writeFileSync(join(directory, 'conferencia.json'), JSON.stringify(adulterated));
    await emptyDatabase(ADULTERATED);
    await expect(restore(ADULTERATED)).rejects.toThrow('não confere com o backup: public.company');
  });
});
