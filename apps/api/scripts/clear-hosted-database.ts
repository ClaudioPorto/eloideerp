import { join, relative } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { connect, createBackup } from './lib/backup.ts';
import { clearDatabase, countContents } from './lib/clear.ts';
import { readAdminUrl, readInput, ROOT, stop } from './lib/hosted.ts';

/**
 * Apaga tudo do banco de testes hospedado, inclusive logins e empresas, para começar do zero.
 * Antes, faz uma cópia em `backups` e pede confirmação. Com `--sem-copia`, não faz a cópia.
 */
const WORD = 'APAGAR';

const skipsBackup = parseArgs({
  options: { 'sem-copia': { type: 'boolean', default: false } },
}).values['sem-copia'];
if (!process.stdin.isTTY) stop('Rode este comando em um terminal: ele pede uma confirmação.');

const url = readAdminUrl(readInput());
const admin = await connect(url).catch((error: Error) =>
  stop(`Não consegui entrar no banco: ${error.message}`),
);
const { users, companies } = await countContents(admin).catch((error: Error) =>
  stop(`Nada foi apagado. Este não parece ser o banco do EloideERP: ${error.message}`),
);

console.log(`
Banco: ${url.hostname}
Logins: ${users}. Empresas: ${companies}.
Tudo isso vai ser apagado, com todos os registros. ${skipsBackup ? 'Sem cópia, não tem volta.' : 'Antes, faço uma cópia.'}
`);
const terminal = createInterface({ input: process.stdin, output: process.stdout });
const typed = await terminal.question(`Para continuar, digite ${WORD} e aperte Enter: `);
terminal.close();
if (typed.trim().toUpperCase() !== WORD) stop('Nada foi apagado.');

if (!skipsBackup) {
  const name = `${new Date().toISOString().slice(0, 19).replace('T', '-').replaceAll(':', '')}-antes-de-zerar`;
  const target = join(ROOT, 'backups', name);
  await createBackup(url, target).catch((error: Error) =>
    stop(`
Nada foi apagado, porque a cópia não foi feita. ${error.message}
Se os dados são só de teste e você não precisa deles, rode: pnpm db:clear:hosted --sem-copia`),
  );
  console.log(`Cópia pronta em ${relative(ROOT, target)}.`);
}
await clearDatabase(admin).catch((error: Error) =>
  stop(
    `Nada foi apagado. ${error.message}\nFeche o sistema em todos os aparelhos e tente de novo.`,
  ),
);
await admin.end();
console.log('Banco zerado. Agora crie sua conta de novo no site.');
