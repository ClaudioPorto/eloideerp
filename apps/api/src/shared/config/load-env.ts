import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';

/** Carrega o .env da raiz do projeto, se existir. Variáveis já definidas têm prioridade. */
export function loadLocalEnv(): void {
  const file = resolve(import.meta.dirname, '../../../../../.env');
  if (existsSync(file)) loadEnvFile(file);
}
