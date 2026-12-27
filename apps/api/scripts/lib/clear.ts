import { type Client, escapeIdentifier } from 'pg';
import { asOwner } from './backup.ts';

/** Fica o que vem das migrações: limites e códigos oficiais (`catalog`) e a lista das já aplicadas. */
const CLEARED = `n.nspname IN ('public', 'identity', 'operation') AND c.relname <> '_prisma_migrations'`;

async function tablesOf(client: Client): Promise<string[]> {
  const { rows } = await client.query<{ schema: string; name: string }>(
    `SELECT n.nspname AS schema, c.relname AS name
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r', 'p') AND ${CLEARED}
      ORDER BY 1, 2`,
  );
  return rows.map(({ schema, name }) => `${escapeIdentifier(schema)}.${escapeIdentifier(name)}`);
}

/** O que existe hoje, para a pessoa reconhecer o banco antes de confirmar. */
export function countContents(admin: Client): Promise<{ users: number; companies: number }> {
  return asOwner(admin, async () => {
    await admin.query('SET row_security = off');
    const { rows } = await admin.query<{ users: number; companies: number }>(
      `SELECT (SELECT count(*)::int FROM identity."user") AS users,
              (SELECT count(*)::int FROM public.company) AS companies`,
    );
    return rows[0]!;
  });
}

/**
 * Apaga logins, empresas e registros, tudo ou nada. A estrutura, as permissões e as tabelas de
 * referência fiscal ficam. Devolve quantas tabelas esvaziou.
 */
export function clearDatabase(admin: Client): Promise<number> {
  return asOwner(admin, async () => {
    const tables = await tablesOf(admin);
    await admin.query('BEGIN');
    try {
      // Sem isto, o comando esperaria sem fim por alguém que esteja usando o sistema.
      await admin.query("SET LOCAL lock_timeout = '15s'");
      // Sem CASCADE: se uma tabela que fica apontar para uma que sai, o banco recusa.
      await admin.query(`TRUNCATE ${tables.join(', ')}`);
      await admin.query('SET LOCAL row_security = off');
      for (const table of tables) {
        const { rowCount } = await admin.query(`SELECT 1 FROM ${table} LIMIT 1`);
        if (rowCount) throw new Error(`${table} ainda tem dados.`);
      }
      await admin.query('COMMIT');
    } catch (error) {
      await admin.query('ROLLBACK');
      throw error;
    }
    return tables.length;
  });
}
