import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { parseArgs, parseEnv } from 'node:util';
import { type Client, escapeIdentifier, escapeLiteral } from 'pg';
import { databaseConnection, isLocalDatabase } from '../src/shared/database/connection.ts';
import { SUPABASE_CA } from '../src/shared/database/supabase-ca.ts';
import { APP, connect, OWNER, readManifest, restoreBackup } from './lib/backup.ts';
import { API_DIR, readAdminUrl, readInput, ROOT, stop } from './lib/hosted.ts';

/**
 * Prepara o banco de testes hospedado: cria os papéis, aplica as migrações, confere o isolamento
 * e grava as variáveis da API para a Vercel. Pode ser executado de novo para aplicar migrações;
 * mantém a senha que a API já usa e não apaga dados. Nenhuma senha é mostrada na tela.
 *
 * Com `--restaurar <pasta>`, traz antes os dados de um backup. Só aceita um banco vazio.
 */
const OUTPUT = join(ROOT, '.env.vercel');

function readSettings() {
  const input = readInput();
  const admin = readAdminUrl(input);
  const webOrigin = input.readUrl('WEB_ORIGIN').origin;
  if (!/^smtps?:$/.test(input.readUrl('SMTP_URL').protocol)) {
    stop(
      'SMTP_URL precisa começar com smtps://, como no modelo smtps://usuario:senha@servidor:465.',
    );
  }
  return { admin, webOrigin, smtpUrl: input.read('SMTP_URL'), mailFrom: input.read('MAIL_FROM') };
}

/** O pooler do Supabase identifica o projeto pelo sufixo do usuário: `postgres.<projeto>`. */
function urlFor(admin: URL, role: string, password: string): URL {
  const [, ...project] = decodeURIComponent(admin.username).split('.');
  const url = new URL(admin.href);
  url.username = [role, ...project].join('.');
  url.password = password;
  return url;
}

async function roleExists(client: Client, role: string): Promise<boolean> {
  return !!(await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role])).rowCount;
}

/** Evita misturar o ERP com outro sistema que já use o banco. */
async function refuseForeignDatabase(client: Client): Promise<void> {
  if (await roleExists(client, OWNER)) return;
  const { rowCount } = await client.query(
    `SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') LIMIT 1`,
  );
  if (rowCount) stop('Este banco já tem tabelas de outro sistema. Crie um projeto novo e vazio.');
}

const isWrongPassword = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === '28P01';

/** Se a API já entra com a senha guardada, não há o que trocar. */
async function canConnect(url: URL): Promise<boolean> {
  try {
    await (await connect(url)).end();
    return true;
  } catch (error) {
    if (isWrongPassword(error)) return false;
    throw error;
  }
}

/** O pooler do Supabase ainda recusa a senha nova por alguns segundos depois da troca. */
async function connectAfterChange(url: URL): Promise<Client> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await connect(url);
    } catch (error) {
      if (!isWrongPassword(error) || attempt === 10) throw error;
      if (attempt === 1) console.log('Esperando o banco aceitar a senha da API...');
      await setTimeout(5_000);
    }
  }
}

async function createRoles(client: Client, passwords: Record<string, string>): Promise<void> {
  await client.query('BEGIN');
  for (const [role, password] of Object.entries(passwords)) {
    // O administrador do Supabase não é superusuário e só pode trocar a senha de um papel pronto.
    const options = (await roleExists(client, role))
      ? 'ALTER ROLE %s WITH LOGIN PASSWORD '
      : 'CREATE ROLE %s WITH LOGIN NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD ';
    await client.query(
      options.replace('%s', () => escapeIdentifier(role)) + escapeLiteral(password),
    );
  }
  const { rows } = await client.query<{ name: string }>('SELECT current_database() AS name');
  const database = escapeIdentifier(rows[0]!.name);
  await client.query(`GRANT CONNECT, CREATE ON DATABASE ${database} TO ${OWNER}`);
  await client.query(`GRANT CONNECT ON DATABASE ${database} TO ${APP}`);
  await client.query(`GRANT USAGE, CREATE ON SCHEMA public TO ${OWNER}`);
  await client.query(`GRANT USAGE ON SCHEMA public TO ${APP}`);
  await client.query('CREATE SCHEMA IF NOT EXISTS extensions');
  await client.query('CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions');
  await client.query('COMMIT');
}

/** O Prisma tem opções próprias de TLS e lê o certificado de um arquivo. */
function migrate(owner: URL): void {
  const directory = mkdtempSync(join(tmpdir(), 'eloide-'));
  try {
    const url = new URL(databaseConnection(owner.href).connectionString);
    if (!isLocalDatabase(owner.href)) {
      url.searchParams.set('sslmode', 'require');
      url.searchParams.set('sslaccept', 'strict');
      if (url.hostname.includes('.supabase.')) {
        const certificate = join(directory, 'supabase-ca.crt');
        writeFileSync(certificate, SUPABASE_CA);
        url.searchParams.set('sslcert', certificate);
      }
    }
    const cli = join(API_DIR, 'node_modules/prisma/build/index.js');
    const { status } = spawnSync(process.execPath, [cli, 'migrate', 'deploy'], {
      cwd: API_DIR,
      stdio: 'inherit',
      env: { ...process.env, MIGRATION_DATABASE_URL: url.href },
    });
    if (status !== 0) stop('As migrações falharam. A mensagem acima diz o motivo.');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** Confere no banco hospedado o que a ADR-0003 exige, em vez de supor. */
async function verify(admin: Client, app: URL): Promise<void> {
  const problems: string[] = [];
  const { rows: roles } = await admin.query<{ rolname: string }>(
    `SELECT rolname FROM pg_roles
      WHERE rolname IN ('${OWNER}', '${APP}')
        AND (rolsuper OR rolbypassrls OR rolcreaterole)`,
  );
  problems.push(...roles.map(({ rolname }) => `${rolname} tem privilégio demais`));

  const { rows: tables } = await admin.query<{ name: string }>(
    `SELECT DISTINCT format('%s.%s', n.nspname, c.relname) AS name
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) AS acl
       LEFT JOIN pg_roles r ON r.oid = acl.grantee
      WHERE n.nspname IN ('public', 'identity', 'catalog', 'operation') AND c.relkind IN ('r', 'p', 'v')
        AND coalesce(r.rolname, 'PUBLIC') NOT IN ('${OWNER}', '${APP}')`,
  );
  problems.push(...tables.map(({ name }) => `${name} está aberta a outro papel`));

  const { rows: open } = await admin.query<{ name: string }>(
    `SELECT DISTINCT c.relname AS name
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id'
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
        AND NOT (c.relrowsecurity AND c.relforcerowsecurity)`,
  );
  problems.push(...open.map(({ name }) => `${name} está sem isolamento entre clientes`));

  // Usa o mesmo caminho da API. Sem cliente definido, nada pode aparecer.
  const client = await connectAfterChange(app);
  try {
    const { rows } = await client.query<{ who: string; total: number }>(
      'SELECT current_user AS who, (SELECT count(*)::int FROM tenant) AS total',
    );
    if (rows[0]?.who !== APP) problems.push('a API não entra no banco com o papel restrito');
    if (rows[0]?.total !== 0) problems.push('a API enxerga clientes sem escopo definido');
  } finally {
    await client.end();
  }
  if (problems.length) stop(`Não use este banco. Problemas:\n- ${problems.join('\n- ')}`);
}

const { restaurar } = parseArgs({ options: { restaurar: { type: 'string' } } }).values;
// O pnpm roda o script dentro de `apps/api`; o caminho é relativo à raiz do projeto.
const backup = restaurar === undefined ? undefined : resolve(ROOT, restaurar);
if (backup && !existsSync(join(backup, 'conferencia.json'))) {
  stop(`Não encontrei um backup em ${backup}.`);
}
const input = readSettings();
// Numa nova execução, o que a API já usa é mantido: só o papel das migrações troca de senha.
const previous = existsSync(OUTPUT) ? parseEnv(readFileSync(OUTPUT, 'utf8')) : {};
const previousApp = URL.canParse(previous.DATABASE_URL ?? '')
  ? new URL(previous.DATABASE_URL ?? '')
  : undefined;
const passwords = {
  [OWNER]: randomBytes(24).toString('base64url'),
  [APP]:
    (previousApp?.hostname === input.admin.hostname && previousApp.password) ||
    randomBytes(24).toString('base64url'),
};
const app = urlFor(input.admin, APP, passwords[APP]);
// A API usa o pooler por transação, feito para processos que abrem e fecham a toda hora.
if (app.hostname.endsWith('.pooler.supabase.com')) app.port = '6543';

const admin = await connect(input.admin).catch((error: Error) =>
  stop(`Não consegui entrar no banco: ${error.message}`),
);
try {
  await refuseForeignDatabase(admin);
  // Trocar a senha, mesmo por outra igual, derruba a entrada pelo pooler por alguns segundos.
  const keepsApp = passwords[APP] === previousApp?.password && (await canConnect(app));
  await createRoles(admin, keepsApp ? { [OWNER]: passwords[OWNER] } : passwords);
  const owner = urlFor(input.admin, OWNER, passwords[OWNER]);
  if (backup) {
    const started = Date.now();
    await restoreBackup(input.admin, owner, backup).catch((error: Error) =>
      stop(`A restauração falhou. ${error.message}`),
    );
    console.log(
      `Backup de ${readManifest(backup).createdAt} restaurado e conferido em ${((Date.now() - started) / 1000).toFixed(1)} s.`,
    );
  }
  migrate(owner);
  await verify(admin, app);
} finally {
  await admin.end();
}

// ADR-0007: longe da API, cada consulta demora mais de 100 ms. Muda junto com `regions` dos
// arquivos vercel.json: us-east-1 é iad1, e sa-east-1 é gru1.
const region = /^aws-\d+-(.+)\.pooler\.supabase\.com$/.exec(input.admin.hostname)?.[1];
if (region && region !== 'us-east-1') {
  console.warn(`
Atenção: este banco fica em ${region}, e a API roda perto de us-east-1. As telas vão ficar lentas.
Mude "regions" em apps/api/vercel.json e apps/web/vercel.json para a região do banco.`);
}

const variables = {
  DATABASE_URL: app.href,
  DATABASE_POOL_MAX: '3',
  AUTH_SECRET: previous.AUTH_SECRET || randomBytes(32).toString('base64url'),
  WEB_ORIGIN: input.webOrigin,
  SMTP_URL: input.smtpUrl,
  MAIL_FROM: input.mailFrom,
  TRUST_PROXY: '1',
};
writeFileSync(
  OUTPUT,
  Object.entries(variables)
    .map(([name, value]) => `${name}="${value}"\n`)
    .join(''),
  { mode: 0o600 },
);
console.log(`
Banco pronto e isolamento conferido.
As variáveis da API estão em .env.vercel. Na Vercel, importe esse arquivo no projeto da API, em
Settings > Environment Variables, e publique de novo. Se já importou antes e nada mudou no
arquivo, não precisa repetir.`);
