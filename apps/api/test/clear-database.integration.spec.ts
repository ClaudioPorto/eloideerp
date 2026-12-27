import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createBackup, restoreBackup } from '../scripts/lib/backup.ts';
import { clearDatabase, countContents } from '../scripts/lib/clear.ts';
import { Person } from './person.ts';
import { startTestApp } from './test-app.ts';
import { testConfig } from './test-config.ts';

/** Uma cópia: os outros testes usam o banco principal ao mesmo tempo. */
const COPY = 'eloide_teste_zerado';
/** Como o administrador do Supabase: ignora o RLS, mas não é superusuário. */
const HOSTED_ADMIN = 'eloide_teste_administrador';

// Carrega o .env antes de ler os endereços.
testConfig();
const directory = mkdtempSync(join(tmpdir(), 'eloide-zerar-'));
const adminUrl = new URL(process.env.ADMIN_DATABASE_URL!);
const ownerUrl = new URL(process.env.MIGRATION_DATABASE_URL!);
const inDatabase = (url: URL, name: string): URL => {
  const copy = new URL(url.href);
  copy.pathname = `/${name}`;
  return copy;
};
const superuser = new Client({ connectionString: adminUrl.href });
let copy: Client;

const dropAll = async () => {
  await superuser.query(`DROP DATABASE IF EXISTS ${COPY} WITH (FORCE)`);
  await superuser.query(`DROP ROLE IF EXISTS ${HOSTED_ADMIN}`);
};

beforeAll(async () => {
  const test = await startTestApp();
  await (await new Person(test).join()).registerCompany();
  await test.app.close();
  await createBackup(inDatabase(adminUrl, ownerUrl.pathname.slice(1)), directory);

  await superuser.connect();
  await dropAll();
  await superuser.query(`CREATE DATABASE ${COPY} OWNER eloide_owner`);
  await superuser.query(`CREATE ROLE ${HOSTED_ADMIN} WITH LOGIN BYPASSRLS PASSWORD 'teste-local'`);
  await superuser.query(`GRANT eloide_owner TO ${HOSTED_ADMIN} WITH ADMIN TRUE, INHERIT FALSE`);
  const target = inDatabase(adminUrl, COPY);
  const extensions = new Client({ connectionString: target.href });
  await extensions.connect();
  await extensions.query('CREATE EXTENSION btree_gist');
  await extensions.end();
  await restoreBackup(target, inDatabase(ownerUrl, COPY), directory);
  target.username = HOSTED_ADMIN;
  target.password = 'teste-local';
  copy = new Client({ connectionString: target.href });
  await copy.connect();
}, 60_000);

afterAll(async () => {
  await copy?.end();
  await dropAll();
  await superuser.end();
  rmSync(directory, { recursive: true, force: true });
});

it('apaga logins, empresas e registros, e mantém as migrações e as referências fiscais', async () => {
  const kept = async () => {
    const reader = new Client({ connectionString: inDatabase(adminUrl, COPY).href });
    await reader.connect();
    const { rows } = await reader.query<Record<string, number>>(
      `SELECT (SELECT count(*)::int FROM public._prisma_migrations) AS migrations,
              (SELECT count(*)::int FROM catalog.legal_nature) AS natures,
              (SELECT count(*)::int FROM catalog.mei_revenue_limit) AS limits`,
    );
    await reader.end();
    return rows[0]!;
  };
  const before = await kept();
  expect(Math.min(...Object.values(before))).toBeGreaterThan(0);
  const { users, companies } = await countContents(copy);
  expect(Math.min(users, companies)).toBeGreaterThan(0);

  expect(await clearDatabase(copy)).toBeGreaterThan(30);

  expect(await countContents(copy)).toEqual({ users: 0, companies: 0 });
  expect(await kept()).toEqual(before);
});
