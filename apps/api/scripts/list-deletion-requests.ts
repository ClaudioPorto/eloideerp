import { parseArgs } from 'node:util';
import { isLocalDatabase } from '../src/shared/database/connection.ts';
import { loadLocalEnv } from '../src/shared/config/load-env.ts';
import { todayInBrazil } from '../src/shared/time/civil-date.ts';
import { asOwner, connect } from './lib/backup.ts';
import { openDeletionRequests } from './lib/deletion-requests.ts';
import { readAdminUrl, readInput, stop } from './lib/hosted.ts';

/** Lista os pedidos de exclusão em aberto. Só lê. Sem `--hospedado`, atua no banco local. */
function readArguments() {
  try {
    return parseArgs({ options: { hospedado: { type: 'boolean', default: false } } }).values;
  } catch {
    return stop('Uso: pnpm deletion:list [--hospedado]');
  }
}

/** Entra como administrador, porque a lista reúne todos os clientes. */
function localUrl(): URL {
  loadLocalEnv();
  const { ADMIN_DATABASE_URL: admin, MIGRATION_DATABASE_URL: owner } = process.env;
  if (!admin || !owner) {
    stop('Defina ADMIN_DATABASE_URL e MIGRATION_DATABASE_URL. Copie .env.example para .env.');
  }
  if (!isLocalDatabase(admin)) {
    stop('ADMIN_DATABASE_URL não é o banco local. Para o ambiente hospedado, use --hospedado.');
  }
  const url = new URL(admin);
  url.pathname = new URL(owner).pathname;
  return url;
}

const { hospedado } = readArguments();
const client = await connect(hospedado ? readAdminUrl(readInput()) : localUrl()).catch(
  (error: Error) => stop(`Não consegui entrar no banco: ${error.message}`),
);
try {
  const requests = await asOwner(client, () => openDeletionRequests(client));
  console.log(
    requests.length
      ? `Pedidos de exclusão em aberto: ${requests.length}`
      : 'Nenhum pedido de exclusão em aberto.',
  );
  for (const { requestedAt, name, email } of requests) {
    console.log(`${todayInBrazil(requestedAt)}  ${name} <${email}>`);
  }
} catch (error) {
  console.error(`Não consegui ler os pedidos. ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
