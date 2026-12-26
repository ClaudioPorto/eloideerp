import type { TenantTransaction } from '../../../shared/database/database.service.ts';

/** Quem bloqueia vários usa sempre a mesma ordem, para dois pedidos não esperarem um pelo outro. */
export async function lockTitles(tx: TenantTransaction, tenantId: string, ids: string[]) {
  const keys = ids.map((id) => `financial_title:${tenantId}:${id.toLowerCase()}`);
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(key, 0)) FROM unnest(${keys}::text[]) AS key`;
}
