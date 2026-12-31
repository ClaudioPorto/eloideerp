import { parseArgs } from 'node:util';
import { asOwner, connect } from './lib/backup.ts';
import { localOwnerUrl, readAdminUrl, readInput, stop } from './lib/hosted.ts';
import { setPlatformAdmin } from './lib/platform-admin.ts';

/**
 * Diz quem administra o EloideERP: vê os clientes e cuida das licenças e dos planos. Sem
 * `--hospedado`, atua no banco local.
 */
const USAGE = `Uso: pnpm admin:grant --email pessoa@exemplo.com [--remover] [--hospedado]`;

function readArguments() {
  try {
    return parseArgs({
      options: {
        email: { type: 'string' },
        remover: { type: 'boolean', default: false },
        hospedado: { type: 'boolean', default: false },
      },
    }).values;
  } catch {
    return stop(USAGE);
  }
}

const { email, remover, hospedado } = readArguments();
if (!email) stop(USAGE);

const client = await connect(hospedado ? readAdminUrl(readInput()) : localOwnerUrl()).catch(
  (error: Error) => stop(`Não consegui entrar no banco: ${error.message}`),
);
const run = () => setPlatformAdmin(client, email, !remover);
try {
  await (hospedado ? asOwner(client, run) : run());
  console.log(
    remover
      ? 'Esta conta não administra mais o EloideERP.'
      : 'Esta conta administra o EloideERP. A área fica em /admin, no site.',
  );
} catch (error) {
  console.error(`Nada mudou. ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
