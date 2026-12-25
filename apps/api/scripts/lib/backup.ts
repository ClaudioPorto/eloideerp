import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client, escapeIdentifier } from 'pg';
import { databaseConnection, isLocalDatabase } from '../../src/shared/database/connection.ts';
import { SUPABASE_CA } from '../../src/shared/database/supabase-ca.ts';

export const OWNER = 'eloide_owner';
export const APP = 'eloide_app';

const SCHEMAS = ['public', 'identity', 'catalog', 'operation'];

/** Sessões e códigos valem como senha e vencem logo. Depois de restaurar, é preciso entrar de novo. */
const WITHOUT_DATA = ['identity.session', 'identity.verification', 'identity.rate_limit'];

const DUMP = 'banco.dump';
const MANIFEST = 'conferencia.json';

/** Linhas e resumo do conteúdo de cada tabela. Dois bancos com o mesmo resultado têm os mesmos dados. */
export type Fingerprint = Record<string, { rows: number; hash: string }>;

export interface Manifest {
  createdAt: string;
  tables: Fingerprint;
}

export async function connect(url: URL): Promise<Client> {
  const client = new Client({ ...databaseConnection(url.href), connectionTimeoutMillis: 10_000 });
  await client.connect();
  return client;
}

async function serverMajor(client: Client): Promise<number> {
  const { rows } = await client.query<{ major: number }>(
    "SELECT current_setting('server_version_num')::int / 10000 AS major",
  );
  return rows[0]!.major;
}

/**
 * O administrador do Supabase não é superusuário: ignora o RLS, mas só usa as tabelas enquanto
 * herda o papel que é dono delas. A permissão dura o tempo de `work`.
 */
export async function asOwner<T>(admin: Client, work: () => Promise<T>): Promise<T> {
  const { rows } = await admin.query<{ super: boolean; bypass: boolean }>(
    'SELECT rolsuper AS super, rolbypassrls AS bypass FROM pg_roles WHERE rolname = current_user',
  );
  if (rows[0]!.super) return work();
  if (!rows[0]!.bypass) {
    throw new Error('O usuário de ADMIN_DATABASE_URL não pode ler os dados de todos os clientes.');
  }
  await admin.query(`GRANT ${OWNER} TO CURRENT_USER WITH INHERIT TRUE`);
  try {
    return await work();
  } finally {
    await admin.query(`REVOKE ${OWNER} FROM CURRENT_USER`);
  }
}

async function fingerprint(client: Client): Promise<Fingerprint> {
  // Com `row_security` desligado, uma leitura que esconderia linhas falha em vez de vir incompleta.
  await client.query("SET LOCAL row_security = off; SET LOCAL timezone = 'UTC'");
  const { rows: tables } = await client.query<{ schema: string; name: string }>(
    `SELECT n.nspname AS schema, c.relname AS name
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = ANY($1) AND c.relkind = 'r'
      ORDER BY 1, 2`,
    [SCHEMAS],
  );
  const result: Fingerprint = {};
  for (const { schema, name } of tables) {
    const table = `${schema}.${name}`;
    if (WITHOUT_DATA.includes(table)) continue;
    const { rows } = await client.query<{ rows: number; hash: string }>(
      `SELECT count(*)::int AS rows, md5(coalesce(string_agg(hash, '' ORDER BY hash), '')) AS hash
         FROM (SELECT md5(t::text) AS hash
                 FROM ${escapeIdentifier(schema)}.${escapeIdentifier(name)} t) AS content`,
    );
    result[table] = rows[0]!;
  }
  return result;
}

const majorOf = (command: string): number =>
  Number(
    /\(PostgreSQL\) (\d+)/.exec(
      spawnSync(command, ['--version'], { encoding: 'utf8' }).stdout,
    )?.[1],
  );

/** Usa o programa instalado, se for da versão do servidor ou mais novo. Senão, usa o Docker. */
function runTool(
  tool: 'pg_dump' | 'pg_restore',
  url: URL,
  major: number,
  directory: string,
  args: (path: (file: string) => string) => string[],
): string {
  const local = isLocalDatabase(url.href);
  const installed = [tool, `C:\\Program Files\\PostgreSQL\\${major}\\bin\\${tool}.exe`].find(
    (command) => majorOf(command) >= major,
  );
  const inDocker = !installed;
  const path = (file: string) => (inDocker ? `/backup/${file}` : join(directory, file));
  if (!local) writeFileSync(join(directory, 'ca.crt'), SUPABASE_CA);

  const connection: Record<string, string> = {
    // Dentro do contêiner, no Windows e no macOS, `localhost` é o próprio contêiner.
    PGHOST:
      local && inDocker && process.platform !== 'linux' ? 'host.docker.internal' : url.hostname,
    PGPORT: url.port || '5432',
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGCONNECT_TIMEOUT: '10',
    ...(local
      ? { PGSSLMODE: 'disable' }
      : { PGSSLMODE: 'verify-full', PGSSLROOTCERT: path('ca.crt') }),
  };
  const [command, prefix] = installed
    ? [installed, []]
    : [
        'docker',
        [
          ...['run', '--rm', '--volume', `${directory}:/backup`],
          ...(process.platform === 'linux'
            ? ['--network', 'host', '--user', `${process.getuid!()}:${process.getgid!()}`]
            : []),
          // Só o nome: o valor vem do ambiente e a senha não aparece na lista de processos.
          ...Object.keys(connection).flatMap((name) => ['--env', name]),
          `postgres:${major}`,
          tool,
        ],
      ];
  const { status, error, stdout, stderr } = spawnSync(command, [...prefix, ...args(path)], {
    encoding: 'utf8',
    env: { ...process.env, ...connection },
  });
  if (error) {
    throw new Error(
      `Instale o PostgreSQL ${major} ou abra o Docker Desktop: não encontrei o ${tool}.`,
    );
  }
  if (status !== 0) throw new Error(`O ${tool} falhou:\n${stderr}`);
  return stdout;
}

function inTemporaryDirectory(work: (directory: string) => void): void {
  const directory = mkdtempSync(join(tmpdir(), 'eloide-'));
  try {
    work(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** Grava em `target` a cópia e a conferência, tiradas do mesmo instante do banco. */
export async function createBackup(url: URL, target: string): Promise<Manifest> {
  const admin = await connect(url);
  try {
    return await asOwner(admin, async () => {
      await admin.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      try {
        const { rows } = await admin.query<{ snapshot: string; now: Date }>(
          'SELECT pg_export_snapshot() AS snapshot, now()',
        );
        const { snapshot, now } = rows[0]!;
        const major = await serverMajor(admin);
        const manifest = { createdAt: now.toISOString(), tables: await fingerprint(admin) };
        inTemporaryDirectory((directory) => {
          runTool('pg_dump', url, major, directory, (path) => [
            '--format=custom',
            '--no-owner',
            `--snapshot=${snapshot}`,
            ...SCHEMAS.map((schema) => `--schema=${schema}`),
            ...WITHOUT_DATA.map((table) => `--exclude-table-data=${table}`),
            `--file=${path(DUMP)}`,
          ]);
          mkdirSync(target, { recursive: true, mode: 0o700 });
          copyFileSync(join(directory, DUMP), join(target, DUMP));
          chmodSync(join(target, DUMP), 0o600);
        });
        writeFileSync(join(target, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`, {
          mode: 0o600,
        });
        return manifest;
      } finally {
        await admin.query('ROLLBACK');
      }
    });
  } finally {
    await admin.end();
  }
}

export function readManifest(source: string): Manifest {
  return JSON.parse(readFileSync(join(source, MANIFEST), 'utf8')) as Manifest;
}

/**
 * Restaura em um banco vazio, com os papéis já criados, e compara cada tabela com a conferência
 * gravada no backup. Entra como dono: o RLS só é ligado depois de os dados entrarem.
 */
export async function restoreBackup(adminUrl: URL, ownerUrl: URL, source: string): Promise<void> {
  const manifest = readManifest(source);
  const admin = await connect(adminUrl);
  try {
    const { rowCount } = await admin.query(
      `SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = ANY($1) AND c.relkind IN ('r', 'p') LIMIT 1`,
      [SCHEMAS],
    );
    if (rowCount) throw new Error('Este banco já tem tabelas. Restaure em um banco novo e vazio.');

    const major = await serverMajor(admin);
    inTemporaryDirectory((directory) => {
      copyFileSync(resolve(source, DUMP), join(directory, DUMP));
      const list = runTool('pg_restore', ownerUrl, major, directory, (path) => [
        '--list',
        path(DUMP),
      ]);
      // Todo banco já nasce com o esquema `public`.
      const items = list
        .split('\n')
        .filter((line) => !/ SCHEMA - public | SCHEMA public /.test(line));
      writeFileSync(join(directory, 'itens'), items.join('\n'));
      runTool('pg_restore', ownerUrl, major, directory, (path) => [
        '--no-owner',
        '--exit-on-error',
        '--single-transaction',
        `--use-list=${path('itens')}`,
        `--dbname=${decodeURIComponent(ownerUrl.pathname.slice(1))}`,
        path(DUMP),
      ]);
    });

    const restored = await asOwner(admin, async () => {
      await admin.query('BEGIN READ ONLY');
      try {
        return await fingerprint(admin);
      } finally {
        await admin.query('ROLLBACK');
      }
    });
    const names = new Set([...Object.keys(manifest.tables), ...Object.keys(restored)]);
    const different = [...names].filter(
      (name) =>
        manifest.tables[name]?.rows !== restored[name]?.rows ||
        manifest.tables[name]?.hash !== restored[name]?.hash,
    );
    if (different.length) {
      throw new Error(`O banco restaurado não confere com o backup: ${different.join(', ')}.`);
    }
  } finally {
    await admin.end();
  }
}
