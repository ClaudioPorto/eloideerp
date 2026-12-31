import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setContract } from '../scripts/lib/contract.ts';
import { subscribe } from './billing.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';
import { testConfig } from './test-config.ts';

/**
 * As tabelas e referências vêm do catálogo do banco: uma tabela nova entra nestes testes sozinha.
 * Se ela ficar sem linhas no `beforeAll`, o teste falha até que o preparo passe a preenchê-la.
 */
const raw = new Client({ connectionString: testConfig().DATABASE_URL });
await raw.connect();
const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
await owner.connect();

/** `tenant` é a raiz: o próprio `id` faz o papel de `tenant_id`. */
const ROOT = 'tenant';

const { rows: tables } = await raw.query<{
  name: string;
  secured: boolean;
  policies: number;
  key: string[];
}>(`
  SELECT c.relname AS name, c.relrowsecurity AND c.relforcerowsecurity AS secured,
    (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS policies,
    ARRAY(
      SELECT a.attname::text FROM pg_constraint k, unnest(k.conkey) WITH ORDINALITY u(num, pos)
      JOIN pg_attribute a ON a.attnum = u.num AND a.attrelid = c.oid
      WHERE k.conrelid = c.oid AND k.contype = 'p' ORDER BY u.pos
    ) AS key
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
    AND c.relname <> '_prisma_migrations'
  ORDER BY c.relname`);

/** Referências entre tabelas de negócio, com as colunas na ordem da chave. */
const { rows: references } = await raw.query<{
  name: string;
  from: string;
  to: string;
  columns: string[];
  targets: string[];
  /** Falso se a API só chega à tabela por uma função do banco. */
  writable: boolean;
}>(`
  SELECT k.conname AS name, k.conrelid::regclass::text AS from, k.confrelid::regclass::text AS to,
    array_agg(a.attname::text ORDER BY u.pos) AS columns,
    array_agg(f.attname::text ORDER BY u.pos) AS targets,
    bool_and(has_column_privilege(k.conrelid, a.attnum, 'INSERT')) AS writable
  FROM pg_constraint k, unnest(k.conkey, k.confkey) WITH ORDINALITY u(num, fnum, pos),
    pg_attribute a, pg_attribute f
  WHERE k.contype = 'f' AND k.connamespace = 'public'::regnamespace
    AND a.attrelid = k.conrelid AND a.attnum = u.num
    AND f.attrelid = k.confrelid AND f.attnum = u.fnum
    AND k.confrelid IN (
      SELECT oid FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname <> '${ROOT}')
  GROUP BY k.oid ORDER BY k.conname`);

const names = tables.map(({ name }) => name);
const owned = names.filter((name) => name !== ROOT);
const tenantColumn = (table: string) => (table === ROOT ? 'id' : 'tenant_id');

type Row = Record<string, unknown>;

/** Valores que não podem se repetir no tenant, para a cópia de uma linha chegar à referência. */
const UNIQUE_VALUES: Record<string, Row> = {
  agreement: { number: 999 },
  bank_statement_line: {
    ...{ occurrence: 999, entry_id: null, transfer_id: null, invoice_payment_id: null },
  },
  commission_payment: { expense_entry_id: null, expense_title_id: null },
  company_activity: { position: 1, cnae_code: '9602501' },
  company_feature: { feature: 'VEHICLES' },
  person: { name: 'Outro nome', document: null },
  // Cancelado, não disputa o lugar do turno aberto do veículo.
  driver_shift: { cancelled_at: '2025-01-10', sale_entry_id: null, sale_title_id: null },
  establishment: { cnpj: '11222333000181' },
  financial_category: { name: 'Outro nome' },
  product: { name: 'Outro nome' },
  purchase_invoice_item: { position: 999 },
  purchase_order: { number: 999 },
  quote: { number: 999 },
  quote_item: { position: 999 },
  subscription: { stripe_subscription_id: 'sub_outra' },
  vehicle: { is_main: false },
  vehicle_extra_cost: { position: 999 },
  vehicle_other_fuel: { fuel: 'DIESEL' },
};

/** Executa como a aplicação, no escopo do tenant, e sempre desfaz. */
async function as<T>(tenantId: string, act: () => Promise<T>): Promise<T> {
  await raw.query('BEGIN');
  try {
    await raw.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    return await act();
  } finally {
    await raw.query('ROLLBACK');
  }
}

const rowsOf = async (table: string, tenantId: string): Promise<Row[]> => {
  const { rows } = await raw.query<{ row: Row }>(
    `SELECT to_jsonb(t) AS row FROM "${table}" t WHERE "${tenantColumn(table)}" = $1`,
    [tenantId],
  );
  return rows.map(({ row }) => row);
};

const firstRow = (table: string, tenantId: string) =>
  as(tenantId, async () => (await rowsOf(table, tenantId))[0]!);

const insert = (table: string, row: Row) =>
  raw.query(`INSERT INTO "${table}" SELECT * FROM jsonb_populate_record(NULL::"${table}", $1)`, [
    JSON.stringify(row),
  ]);

/** Quantas linhas mudaram; sem a permissão no banco, nenhuma. */
async function affected(sql: string, values: string[]): Promise<number> {
  try {
    return (await raw.query(sql, values)).rowCount ?? 0;
  } catch (error) {
    expect(error).toMatchObject({ code: '42501' });
    return 0;
  }
}

let test: TestApp;
let victim: string;
let attacker: string;

/** Cria um tenant com linhas em todas as tabelas. */
async function populate(): Promise<string> {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const { categoryId, entryId, titleId, transferId } = await person.registerFinancials(companyId);
  for (const path of [
    `entries/${entryId}/reversal`,
    `titles/${titleId}/cancellation`,
    `transfers/${transferId}/reversal`,
  ]) {
    await person.http
      .post(`/v1/companies/${companyId}/financial-${path}`)
      .send({ reason: 'Teste' })
      .expect(200);
  }
  await person.http
    .put(`/v1/companies/${companyId}/gross-revenue/categories/${categoryId}`)
    .send({ fromYear: 2025, activity: 'COMMERCE' })
    .expect(204);
  await person.http
    .put(`/v1/companies/${companyId}/mei-obligations/DAS/2025-01-01`)
    .send({ doneOn: '2025-02-20' })
    .expect(204);
  await person.http
    .put(`/v1/companies/${companyId}/features/STOCK`)
    .send({ enabled: false })
    .expect(200);
  await person.http.put('/v1/deletion-request').expect(204);
  await subscribe(test, person);
  await setContract(owner, { email: person.email, resources: ['financeiro', 'fiscal'] });
  return tenantId;
}

beforeAll(async () => {
  test = await startTestApp();
  // Um de cada vez: os contratos usam a mesma conexão.
  victim = await populate();
  attacker = await populate();
});
afterAll(async () => {
  await raw.end();
  await owner.end();
  await test.app.close();
});

describe('estrutura', () => {
  it('encontra as tabelas e as referências de negócio', () => {
    expect(names).toEqual(expect.arrayContaining([ROOT, 'company', 'audit_event']));
    expect(references.length).toBeGreaterThan(0);
  });

  it.each(tables)('$name tem RLS ativa e forçada, política e tenant na chave', (table) => {
    expect(table.secured).toBe(true);
    expect(table.policies).toBeGreaterThan(0);
    expect(table.key[0]).toBe(tenantColumn(table.name));
  });

  it.each(references)('$name inclui o tenant na referência', ({ columns, targets }) => {
    expect(columns).toContain('tenant_id');
    expect(targets[columns.indexOf('tenant_id')]).toBe('tenant_id');
  });
});

describe('acesso de outro tenant', () => {
  it.each(names)('%s: não lê nem encontra linhas', async (table) => {
    expect(await as(victim, () => rowsOf(table, victim))).not.toEqual([]);
    expect(await as(attacker, () => rowsOf(table, victim))).toEqual([]);
    const visible = await as(attacker, () =>
      raw.query(`SELECT DISTINCT "${tenantColumn(table)}" AS tenant FROM "${table}"`),
    );
    expect(visible.rows).toEqual([{ tenant: attacker }]);
  });

  it.each(names)('%s: sem escopo, nada aparece', async (table) => {
    expect((await raw.query(`SELECT 1 FROM "${table}"`)).rows).toEqual([]);
  });

  it.each(names)('%s: não altera nem apaga linhas', async (table) => {
    const column = tenantColumn(table);
    const where = `WHERE "${column}" = $1`;
    const update = `UPDATE "${table}" SET "${column}" = "${column}" ${where}`;
    expect(await as(attacker, () => affected(update, [victim]))).toBe(0);
    const remove = `DELETE FROM "${table}" ${where}`;
    expect(await as(attacker, () => affected(remove, [victim]))).toBe(0);
  });

  it.each(owned)('%s: não grava em nome do outro nem transfere linhas para ele', async (table) => {
    const row = await firstRow(table, attacker);
    const forged = { ...row, tenant_id: victim, ...('id' in row && { id: randomUUID() }) };
    await expect(as(attacker, () => insert(table, forged))).rejects.toMatchObject({
      code: '42501',
    });
    const move = `UPDATE "${table}" SET tenant_id = $1`;
    expect(await as(attacker, () => affected(move, [victim]))).toBe(0);
  });
});

describe('referência cruzada', () => {
  it.each(references)('$name: recusa registro de outro tenant', async (reference) => {
    const { from, to, columns, targets } = reference;
    // Uma tabela com uma linha por empresa não tem `id`: a chave dela é a empresa.
    const key = targets.includes('id') ? 'id' : 'company_id';
    const column = columns[targets.indexOf(key)]!;
    // Parte da linha mais simples que já usa a referência, para outra regra não recusar antes.
    const filled = (item: Row) => Object.values(item).filter((value) => value !== null).length;
    const rows = (await as(attacker, () => rowsOf(from, attacker))).sort(
      (a, b) => filled(a) - filled(b),
    );
    const row = rows.find((item) => item[column] !== null) ?? rows[0]!;
    const own = { ...row, id: randomUUID(), ...UNIQUE_VALUES[from] };
    const target = await firstRow(to, victim);
    // Só o identificador vem do outro tenant: assim, é esta referência que precisa recusar.
    const crossed = { [column]: target[key] };
    // Onde só cabe uma linha por empresa, a tentativa é mudar a que existe.
    const { key: primary } = tables.find(({ name }) => name === from)!;
    const isSingle = primary.join() === 'tenant_id,company_id' && !primary.includes(column);
    const cross = () =>
      isSingle
        ? raw.query(`UPDATE "${from}" SET "${column}" = $1`, [target[key]])
        : insert(from, { ...own, ...crossed });
    await expect(as(attacker, cross)).rejects.toMatchObject(
      reference.writable ? { code: '23503', constraint: reference.name } : { code: '42501' },
    );
  });

  it('a licença não aceita a assinatura de outro tenant', async () => {
    const { id } = await firstRow('subscription', victim);
    const grant = () =>
      raw.query(`SELECT set_license(ARRAY['FISCAL']::capability[], NULL, $1)`, [id]);
    await expect(as(attacker, grant)).rejects.toMatchObject({
      code: '23503',
      constraint: 'contract_tenant_id_subscription_id_fkey',
    });
  });
});
