import { Inject, Injectable } from '@nestjs/common';
import type { Capability } from '../../../generated/prisma/enums.ts';
import { DatabaseService } from '../../../shared/database/database.service.ts';

@Injectable()
export class CapabilitiesService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /** `enabled`: o recurso está ligado. `entitled`: há direito contratual válido agora. */
  check(
    tenantId: string,
    capability: Capability,
  ): Promise<{ enabled: boolean; entitled: boolean }> {
    const now = new Date();
    return this.database.withTenant(tenantId, async (tx) => ({
      enabled: (await tx.tenantCapability.count({ where: { tenantId, capability } })) > 0,
      entitled:
        (await tx.tenantEntitlement.count({
          where: {
            tenantId,
            capability,
            validFrom: { lte: now },
            OR: [{ validTo: null }, { validTo: { gt: now } }],
          },
        })) > 0,
    }));
  }
}
