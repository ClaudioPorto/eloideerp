import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DatabaseService } from '../src/shared/database/database.service.ts';
import { testConfig } from './test-config.ts';

const config = testConfig();
const url = new URL(config.DATABASE_URL);
const database = new DatabaseService({ ...config, DATABASE_URL: url.href });
const raw = new Client({ connectionString: url.href });

const tenantA = randomUUID();
const tenantB = randomUUID();

beforeAll(async () => {
  await raw.connect();
  for (const id of [tenantA, tenantB]) {
    await database.withTenant(id, (tx) => tx.tenant.create({ data: { id } }));
  }
});

afterAll(async () => {
  await raw.end();
  await database.onApplicationShutdown();
});

describe('papel da aplicação', () => {
  it('não é superusuário e não ignora a RLS', async () => {
    const { rows } = await raw.query(
      'SELECT rolsuper, rolbypassrls, rolcreaterole FROM pg_roles WHERE rolname = current_user',
    );
    expect(rows).toEqual([{ rolsuper: false, rolbypassrls: false, rolcreaterole: false }]);
  });

  it('não é dono de nenhuma tabela', async () => {
    const { rows } = await raw.query(
      'SELECT tablename FROM pg_tables WHERE tableowner = current_user',
    );
    expect(rows).toEqual([]);
  });

  it('não pode criar tabelas', async () => {
    await expect(raw.query('CREATE TABLE invasao (id int)')).rejects.toMatchObject({
      code: '42501',
    });
  });
});

describe('RLS', () => {
  it('está ativa e forçada em toda tabela que a aplicação acessa', async () => {
    const { rows } = await raw.query(`
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
        AND has_table_privilege(c.oid, 'SELECT, INSERT, UPDATE, DELETE')`);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row, row.relname).toMatchObject({ relrowsecurity: true, relforcerowsecurity: true });
    }
  });

  it('não mostra linhas sem tenant definido', async () => {
    expect((await raw.query('SELECT id FROM tenant')).rows).toEqual([]);
  });
});

describe('withTenant', () => {
  it('mostra apenas o próprio tenant', async () => {
    const rows = await database.withTenant(tenantA, (tx) => tx.tenant.findMany());
    expect(rows.map((row) => row.id)).toEqual([tenantA]);
  });

  it('não encontra outro tenant pelo identificador direto', async () => {
    const row = await database.withTenant(tenantA, (tx) =>
      tx.tenant.findUnique({ where: { id: tenantB } }),
    );
    expect(row).toBeNull();
  });

  it('recusa gravação em nome de outro tenant', async () => {
    const act = database.withTenant(tenantA, (tx) =>
      tx.tenant.create({ data: { id: randomUUID() } }),
    );
    await expect(act).rejects.toThrow(/row-level security/);
  });

  it('recusa identificador que não é UUID', async () => {
    await expect(
      database.withTenant("' OR true --", (tx) => tx.tenant.findMany()),
    ).rejects.toThrow();
  });

  it('mantém o isolamento em transações simultâneas', async () => {
    const ids = Array.from({ length: 40 }, (_, i) => (i % 2 ? tenantA : tenantB));
    const results = await Promise.all(
      ids.map((id) => database.withTenant(id, (tx) => tx.tenant.findMany())),
    );
    expect(results.map((rows) => rows.map((row) => row.id))).toEqual(ids.map((id) => [id]));
  });

  it('desfaz tudo quando uma etapa falha', async () => {
    const id = randomUUID();
    const act = database.withTenant(id, async (tx) => {
      await tx.tenant.create({ data: { id } });
      throw new Error('falha simulada');
    });
    await expect(act).rejects.toThrow('falha simulada');
    expect(await database.withTenant(id, (tx) => tx.tenant.findMany())).toEqual([]);
  });
});

describe('conexão reutilizada', () => {
  it('não mantém o tenant da transação anterior', async () => {
    await raw.query('BEGIN');
    await raw.query("SELECT set_config('app.tenant_id', $1, true)", [tenantA]);
    expect((await raw.query('SELECT id FROM tenant')).rows).toEqual([{ id: tenantA }]);
    await raw.query('COMMIT');
    expect((await raw.query('SELECT id FROM tenant')).rows).toEqual([]);
  });
});
