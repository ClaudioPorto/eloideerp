import type { ConnectionOptions } from 'node:tls';
import { SUPABASE_CA } from './supabase-ca.ts';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export const isLocalDatabase = (url: string) => LOCAL_HOSTS.has(new URL(url).hostname);

const isSupabase = (url: string) => /\.supabase\.(com|co)$/.test(new URL(url).hostname);

/**
 * Fora da própria máquina, a conexão é sempre cifrada e o servidor precisa provar quem é.
 * Os parâmetros `ssl*` do endereço são descartados, porque poderiam desligar essa conferência.
 */
export function databaseConnection(
  address: string,
  ca = isSupabase(address) ? SUPABASE_CA : undefined,
): { connectionString: string; ssl: ConnectionOptions | false } {
  const url = new URL(address);
  for (const name of [...url.searchParams.keys()]) {
    if (/^(ssl|uselibpqcompat)/i.test(name)) url.searchParams.delete(name);
  }
  const ssl = isLocalDatabase(address)
    ? false
    : { rejectUnauthorized: true, ...(ca !== undefined && { ca }) };
  return { connectionString: url.href, ssl };
}
