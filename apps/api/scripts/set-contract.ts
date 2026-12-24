import { parseArgs } from 'node:util';
import { isLocalDatabase } from '../src/shared/database/connection.ts';
import { loadLocalEnv } from '../src/shared/config/load-env.ts';
import { asOwner, connect } from './lib/backup.ts';
import { RESOURCES, setContract } from './lib/contract.ts';
import { readAdminUrl, readInput, stop } from './lib/hosted.ts';

/**
 * Define o contrato de um cliente: os recursos e, se houver, o último dia. Vale na hora.
 * Sem `--hospedado`, atua no banco local.
 */
const USAGE = `Uso: pnpm contract:set --email pessoa@exemplo.com --recursos financeiro,fiscal [--ate 2027-12-31] [--hospedado]
Recursos: ${Object.keys(RESOURCES).join(', ')}. Para deixar só o cadastro da empresa, use --recursos nenhum.`;

function readArguments() {
  try {
    return parseArgs({
      options: {
        email: { type: 'string' },
        recursos: { type: 'string' },
        ate: { type: 'string' },
        hospedado: { type: 'boolean', default: false },
      },
    }).values;
  } catch {
    return stop(USAGE);
  }
}

const { email, recursos, ate, hospedado } = readArguments();
if (!email || !recursos) stop(USAGE);

function localUrl(): URL {
  loadLocalEnv();
  const value = process.env.MIGRATION_DATABASE_URL;
  if (!value) stop('Defina MIGRATION_DATABASE_URL. Copie .env.example para .env na raiz.');
  if (!isLocalDatabase(value)) {
    stop('MIGRATION_DATABASE_URL não é o banco local. Para o ambiente hospedado, use --hospedado.');
  }
  return new URL(value);
}

const client = await connect(hospedado ? readAdminUrl(readInput()) : localUrl()).catch(
  (error: Error) => stop(`Não consegui entrar no banco: ${error.message}`),
);
const resources = recursos === 'nenhum' ? [] : recursos.split(',').map((name) => name.trim());
const run = () => setContract(client, { email, resources, until: ate });
try {
  const { capabilities, validTo } = await (hospedado ? asOwner(client, run) : run());
  console.log(
    `Contrato valendo agora, ${validTo ? `até ${ate}, inclusive` : 'sem prazo'}. Recursos: ${capabilities.join(', ')}.`,
  );
} catch (error) {
  console.error(`O contrato não mudou. ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
