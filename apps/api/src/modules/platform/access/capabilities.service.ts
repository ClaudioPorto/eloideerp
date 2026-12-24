import { Inject, Injectable } from '@nestjs/common';
import type { Capability } from '../../../generated/prisma/enums.ts';
import { DatabaseService } from '../../../shared/database/database.service.ts';

function validNow() {
  const now = new Date();
  return { validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gt: now } }] };
}

@Injectable()
export class CapabilitiesService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /** Recursos que o cliente pode usar agora: ligados e com direito contratual. */
  available(tenantId: string): Promise<Capability[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      const enabled = await tx.tenantCapability.findMany({
        where: { tenantId },
        select: { capability: true },
        orderBy: { capability: 'asc' },
      });
      const entitled = await tx.tenantEntitlement.findMany({
        where: { tenantId, ...validNow() },
        select: { capability: true },
      });
      const allowed = new Set(entitled.map(({ capability }) => capability));
      return enabled.map(({ capability }) => capability).filter((item) => allowed.has(item));
    });
  }

  /** `enabled`: o recurso está ligado. `entitled`: há direito contratual válido agora. */
  check(
    tenantId: string,
    capability: Capability,
  ): Promise<{ enabled: boolean; entitled: boolean }> {
    return this.database.withTenant(tenantId, async (tx) => ({
      enabled: (await tx.tenantCapability.count({ where: { tenantId, capability } })) > 0,
      entitled:
        (await tx.tenantEntitlement.count({
          where: {
            tenantId,
            capability,
            ...validNow(),
          },
        })) > 0,
    }));
  }
}
