import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { Client, escapeIdentifier, escapeLiteral } from 'pg';
import { databaseConnection, isLocalDatabase } from '../src/shared/database/connection.ts';
import { SUPABASE_CA } from '../src/shared/database/supabase-ca.ts';

/**
 * Prepara o banco de testes hospedado: cria os papéis, aplica as migrações, confere o isolamento
 * e grava as variáveis da API para a Vercel. Pode ser executado de novo para aplicar migrações;
 * mantém a senha que a API já usa e não apaga dados. Nenhuma senha é mostrada na tela.
 */
const OWNER = 'eloide_owner';
const APP = 'eloide_app';
const API_DIR = resolve(import.meta.dirname, '..');
const ROOT = resolve(API_DIR, '../..');
const INPUT = join(ROOT, '.env.hospedagem');
const OUTPUT = join(ROOT, '.env.vercel');

const TEMPLATE = `# Preencha e rode de novo: pnpm db:setup:hosted
# Este arquivo tem senhas. O Git o ignora; não envie a ninguém.

# No Supabase: botão Connect, opção "Session pooler". Troque [YOUR-PASSWORD] pela senha do banco.
ADMIN_DATABASE_URL=

# Endereço do site.
WEB_ORIGIN=https://eloideerp.vercel.app

# Serviço de e-mail, no formato smtps://usuario:senha@servidor:465
# No Resend: smtps://resend:SUA_CHAVE@smtp.resend.com:465
SMTP_URL=
MAIL_FROM="EloideERP <onboarding@resend.dev>"
`;

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

function readInput() {
  if (!existsSync(INPUT)) {
    writeFileSync(INPUT, TEMPLATE, { mode: 0o600 });
    stop(
      'Criei o arquivo .env.hospedagem na raiz do projeto. Preencha e rode este comando de novo.',
    );
  }
  const values = parseEnv(readFileSync(INPUT, 'utf8'));
  const read = (name: string): string =>
    values[name] || stop(`Preencha ${name} no arquivo .env.hospedagem.`);
  const readUrl = (name: string): URL => {
    const value = read(name);
    return URL.canParse(value)
      ? new URL(value)
      : stop(
          `${name} não é um endereço válido. Se a senha tem símbolos, codifique-os: "@" vira "%40".`,
        );
  };
  const admin = readUrl('ADMIN_DATABASE_URL');
  if (decodeURIComponent(admin.password).includes('YOUR-PASSWORD')) {
    stop('Troque [YOUR-PASSWORD] pela senha do banco em ADMIN_DATABASE_URL.');
  }
  if (admin.port === '6543') stop('Use o endereço "Session pooler", com a porta 5432.');
  const webOrigin = readUrl('WEB_ORIGIN').origin;
  if (!/^smtps?:$/.test(readUrl('SMTP_URL').protocol)) {
    stop(
      'SMTP_URL precisa começar com smtps://, como no modelo smtps://usuario:senha@servidor:465.',
    );
  }
  return { admin, webOrigin, smtpUrl: read('SMTP_URL'), mailFrom: read('MAIL_FROM') };
}

async function connect(url: URL): Promise<Client> {
  const client = new Client({ ...databaseConnection(url.href), connectionTimeoutMillis: 10_000 });
  await client.connect();
  return client;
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
      WHERE n.nspname IN ('public', 'identity', 'catalog') AND c.relkind IN ('r', 'p', 'v')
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
  const client = await connect(app);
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

const input = readInput();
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
  await createRoles(admin, passwords);
  migrate(urlFor(input.admin, OWNER, passwords[OWNER]));
  await verify(admin, app);
} finally {
  await admin.end();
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
