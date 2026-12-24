import { Inject, Injectable } from '@nestjs/common';
import type { Capability } from '../../../generated/prisma/enums.ts';
import { DatabaseService } from '../../../shared/database/database.service.ts';
import { CapabilitiesService } from '../../platform/index.ts';

export interface ContractSummary {
  capabilities: Capability[];
  contract: { validFrom: Date; validTo: Date | null } | null;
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
    const [capabilities, contract] = await Promise.all([
      this.capabilities.available(tenantId),
      this.database.withTenant(tenantId, (tx) =>
        tx.contract.findFirst({
          where: {
            tenantId,
            endedAt: null,
            validFrom: { lte: now },
            OR: [{ validTo: null }, { validTo: { gt: now } }],
          },
          select: { validFrom: true, validTo: true },
        }),
      ),
    ]);
    return { capabilities, contract };
  }
}
