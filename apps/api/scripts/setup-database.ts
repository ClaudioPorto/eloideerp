import { Client, escapeIdentifier, escapeLiteral } from 'pg';
import { loadLocalEnv } from '../src/shared/config/load-env.ts';

/**
 * Prepara o PostgreSQL local: cria os papéis e o banco. Pode ser executado várias vezes.
 * Funciona com Docker ou com PostgreSQL instalado. Não apaga dados.
 */
const APP_ROLE = 'eloide_app';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

loadLocalEnv();

function readUrl(name: string): URL {
  const value = process.env[name];
  if (!value) throw new Error(`Defina ${name}. Copie .env.example para .env na raiz do projeto.`);
  const url = new URL(value);
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(`${name} aponta para "${url.hostname}". Este comando só atua no banco local.`);
  }
  return url;
}

async function ensureRole(client: Client, url: URL, options: string): Promise<string> {
  const role = decodeURIComponent(url.username);
  const { rowCount } = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role]);
  await client.query(
    `${rowCount ? 'ALTER' : 'CREATE'} ROLE ${escapeIdentifier(role)} WITH LOGIN NOSUPERUSER ` +
      `NOBYPASSRLS NOCREATEROLE ${options} PASSWORD ${escapeLiteral(decodeURIComponent(url.password))}`,
  );
  return role;
}

const adminUrl = readUrl('ADMIN_DATABASE_URL');
const ownerUrl = readUrl('MIGRATION_DATABASE_URL');
const appUrl = readUrl('DATABASE_URL');
const database = ownerUrl.pathname.slice(1);

if (appUrl.pathname.slice(1) !== database) {
  throw new Error('DATABASE_URL e MIGRATION_DATABASE_URL devem apontar para o mesmo banco.');
}
if (appUrl.username !== APP_ROLE) {
  throw new Error(`O usuário de DATABASE_URL deve ser ${APP_ROLE}, citado nas migrações.`);
}

const admin = new Client({ connectionString: adminUrl.href });
await admin.connect();
try {
  // CREATEDB permite ao `prisma migrate dev` criar o banco temporário de comparação.
  const owner = await ensureRole(admin, ownerUrl, 'CREATEDB');
  await ensureRole(admin, appUrl, 'NOCREATEDB');

  const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [
    database,
  ]);
  if (!rowCount) {
    await admin.query(
      `CREATE DATABASE ${escapeIdentifier(database)} OWNER ${escapeIdentifier(owner)}`,
    );
  }
  await admin.query(`REVOKE ALL ON DATABASE ${escapeIdentifier(database)} FROM PUBLIC`);
  await admin.query(`GRANT CONNECT ON DATABASE ${escapeIdentifier(database)} TO ${APP_ROLE}`);
} finally {
  await admin.end();
}
console.log(`Banco "${database}" pronto. Próximo passo: pnpm db:migrate`);
