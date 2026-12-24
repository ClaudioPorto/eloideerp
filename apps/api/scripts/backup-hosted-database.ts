import { join, relative } from 'node:path';
import { createBackup } from './lib/backup.ts';
import { readAdminUrl, readInput, ROOT, stop } from './lib/hosted.ts';

/**
 * Copia o banco hospedado para a pasta `backups`, que fica fora do Git. Só lê o banco.
 * Para restaurar: `pnpm db:setup:hosted --restaurar backups/<data>`.
 */
const admin = readAdminUrl(readInput());
const started = Date.now();
const name = new Date(started).toISOString().slice(0, 19).replace('T', '-').replaceAll(':', '');
const target = join(ROOT, 'backups', name);

const { tables } = await createBackup(admin, target).catch((error: Error) =>
  stop(`O backup não foi feito. ${error.message}`),
);
const rows = Object.values(tables).reduce((total, table) => total + table.rows, 0);
console.log(`
Backup pronto em ${((Date.now() - started) / 1000).toFixed(1)} s: ${Object.keys(tables).length} tabelas, ${rows} linhas.
Pasta: ${relative(ROOT, target)}
Ela tem dados pessoais e senhas cifradas. Guarde uma cópia fora deste computador, em local protegido.`);
