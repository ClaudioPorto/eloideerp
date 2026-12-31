import type { Capability } from '../../../generated/prisma/enums.ts';
import type { TenantTransaction } from '../../../shared/database/database.service.ts';

/** De onde vem o direito de uso: do cadastro, de quem administra ou de uma assinatura. */
export const LICENSE_ORIGINS = ['INITIAL', 'MANUAL', 'SUBSCRIPTION'] as const;

export interface License {
  origin: (typeof LICENSE_ORIGINS)[number];
  subscriptionId: string | null;
  capabilities: Capability[];
  validFrom: Date;
  validTo: Date | null;
}

const byName = (a: string, b: string) => a.localeCompare(b);

/** A licença que vale agora de cada cliente que tem uma. Sem `tenantId`, `tx` é de quem administra. */
export async function currentLicenses(
  tx: TenantTransaction,
  tenantId?: string,
): Promise<Map<string, License>> {
  const now = new Date();
  const rights = await tx.tenantEntitlement.findMany({
    where: {
      ...(tenantId && { tenantId }),
      validFrom: { lte: now },
      OR: [{ validTo: null }, { validTo: { gt: now } }],
    },
    select: {
      tenantId: true,
      capability: true,
      validFrom: true,
      validTo: true,
      contract: { select: { subscriptionId: true } },
    },
  });
  const licenses = new Map<string, License>();
  for (const { tenantId: owner, capability, contract, validFrom, validTo } of rights) {
    const license = licenses.get(owner);
    if (license) {
      license.capabilities.push(capability);
      license.capabilities.sort(byName);
      continue;
    }
    const subscriptionId = contract?.subscriptionId ?? null;
    licenses.set(owner, {
      origin: !contract ? 'INITIAL' : subscriptionId ? 'SUBSCRIPTION' : 'MANUAL',
      subscriptionId,
      capabilities: [capability],
      validFrom,
      validTo,
    });
  }
  return licenses;
}

/** Uma decisão por vez sobre a licença do cliente, até o fim da transação. */
export async function lockLicense(tx: TenantTransaction, tenantId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`license:${tenantId}`}, 0))`;
}

/** Troca a licença do cliente da transação, a partir de agora, e devolve o novo contrato. */
export async function grantLicense(
  tx: TenantTransaction,
  license: { capabilities: Capability[]; lastDay?: string | null; subscriptionId?: string },
): Promise<string> {
  const { capabilities, lastDay = null, subscriptionId = null } = license;
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    SELECT set_license(${capabilities}::text[]::capability[], ${lastDay}::date, ${subscriptionId}::uuid) AS id`;
  return row!.id;
}

/** Encerra a licença do cliente da transação. As telas fecham, e nada é apagado. */
export async function endLicense(tx: TenantTransaction): Promise<void> {
  await tx.$queryRaw`SELECT set_license(NULL, NULL, NULL)::text`;
}
