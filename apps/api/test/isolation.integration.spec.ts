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
    for (const schema of ['public', 'identity']) {
      await expect(raw.query(`CREATE TABLE ${schema}.invasao (id int)`)).rejects.toMatchObject({
        code: '42501',
      });
    }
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

describe('schema identity', () => {
  it('contém somente as tabelas sem tenant já justificadas', async () => {
    const { rows } = await raw.query(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'identity' ORDER BY tablename",
    );
    expect(rows).toEqual(
      ['account', 'passkey', 'rate_limit', 'session', 'user', 'verification'].map((tablename) => ({
        tablename,
      })),
    );
  });

  it('não permite à aplicação apagar usuários', async () => {
    await expect(raw.query('DELETE FROM identity."user"')).rejects.toMatchObject({ code: '42501' });
  });
});

describe('schema catalog', () => {
  it('a aplicação só lê', async () => {
    const { rows } = await raw.query(`
      SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'catalog' AND c.relkind IN ('r', 'p')
        AND has_table_privilege(c.oid, 'INSERT, UPDATE, DELETE')`);
    expect(rows).toEqual([]);
    expect((await raw.query('SELECT code FROM catalog.legal_nature')).rows).toContainEqual({
      code: '2135',
    });
  });
});

describe('vínculos', () => {
  const [ana, bia] = [randomUUID(), randomUUID()];

  beforeAll(async () => {
    for (const id of [ana, bia]) {
      await database.identity.user.create({
        data: { id, name: 'Pessoa de Teste', email: `${id}@example.com` },
      });
    }
    for (const [tenantId, userId] of [
      [tenantA, ana],
      [tenantA, bia],
      [tenantB, bia],
    ] as const) {
      await database.withTenant(tenantId, (tx) =>
        tx.membership.create({ data: { tenantId, userId, role: 'OWNER' } }),
      );
    }
  });

  it('o usuário só vê os próprios vínculos', async () => {
    const rows = await database.withUser(ana, (tx) => tx.membership.findMany());
    expect(rows.map((row) => [row.tenantId, row.userId])).toEqual([[tenantA, ana]]);
  });

  it('o tenant só vê os vínculos dele', async () => {
    const rows = await database.withTenant(tenantB, (tx) => tx.membership.findMany());
    expect(rows.map((row) => row.userId)).toEqual([bia]);
  });

  it('o usuário não cria vínculo para si mesmo', async () => {
    const act = database.withUser(ana, (tx) =>
      tx.membership.create({ data: { tenantId: tenantB, userId: ana, role: 'OWNER' } }),
    );
    await expect(act).rejects.toThrow(/row-level security/);
  });

  it('um tenant não cria vínculo em outro', async () => {
    const act = database.withTenant(tenantA, (tx) =>
      tx.membership.create({ data: { tenantId: tenantB, userId: ana, role: 'OWNER' } }),
    );
    await expect(act).rejects.toThrow(/row-level security/);
  });

  it('withUser não dá acesso aos dados do tenant', async () => {
    expect(await database.withUser(bia, (tx) => tx.tenant.findMany())).toEqual([]);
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
