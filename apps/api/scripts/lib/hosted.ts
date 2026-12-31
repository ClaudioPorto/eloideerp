import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { loadLocalEnv } from '../../src/shared/config/load-env.ts';
import { isLocalDatabase } from '../../src/shared/database/connection.ts';

export const API_DIR = resolve(import.meta.dirname, '../..');
export const ROOT = resolve(API_DIR, '../..');
const INPUT = join(ROOT, '.env.hospedagem');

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

export function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

/** Leitor de `.env.hospedagem`. Na primeira vez, cria o arquivo e para. */
export function readInput() {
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
  return { read, readUrl };
}

export function readAdminUrl({ readUrl }: ReturnType<typeof readInput>): URL {
  const admin = readUrl('ADMIN_DATABASE_URL');
  if (decodeURIComponent(admin.password).includes('YOUR-PASSWORD')) {
    stop('Troque [YOUR-PASSWORD] pela senha do banco em ADMIN_DATABASE_URL.');
  }
  if (admin.port === '6543') stop('Use o endereço "Session pooler", com a porta 5432.');
  return admin;
}

/** Dono das tabelas no banco da própria máquina. */
export function localOwnerUrl(): URL {
  loadLocalEnv();
  const value = process.env.MIGRATION_DATABASE_URL;
  if (!value) stop('Defina MIGRATION_DATABASE_URL. Copie .env.example para .env na raiz.');
  if (!isLocalDatabase(value)) {
    stop('MIGRATION_DATABASE_URL não é o banco local. Para o ambiente hospedado, use --hospedado.');
  }
  return new URL(value);
}
