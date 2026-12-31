import { Inject, Injectable } from '@nestjs/common';
import type { Capability } from '../../../generated/prisma/enums.ts';
import { DatabaseService } from '../../../shared/database/database.service.ts';
import { CapabilitiesService } from '../../platform/index.ts';
import { currentLicenses } from '../licenses/license.ts';

export interface ContractSummary {
  capabilities: Capability[];
  contract: { validFrom: Date; validTo: Date | null } | null;
  /** Quando o teste grátis acaba. Nulo sem teste ou se ele não tem prazo. */
  trialEndsAt: Date | null;
}

@Injectable()
export class ContractService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CapabilitiesService) private readonly capabilities: CapabilitiesService,
  ) {}

  /** O contrato que vale agora, se houver, e os recursos que o cliente pode usar. */
  async current(tenantId: string): Promise<ContractSummary> {
    const now = new Date();
    const [capabilities, { contract, license }] = await Promise.all([
      this.capabilities.available(tenantId),
      this.database.withTenant(tenantId, async (tx) => ({
        license: (await currentLicenses(tx, tenantId)).get(tenantId),
        contract: await tx.contract.findFirst({
          where: {
            tenantId,
            endedAt: null,
            validFrom: { lte: now },
            OR: [{ validTo: null }, { validTo: { gt: now } }],
          },
          select: { validFrom: true, validTo: true },
        }),
      })),
    ]);
    return {
      capabilities,
      contract,
      trialEndsAt: license?.origin === 'INITIAL' ? license.validTo : null,
    };
  }
}
