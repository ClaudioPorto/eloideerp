import { Inject, Injectable } from '@nestjs/common';
import type { MembershipRole } from '../../../generated/prisma/enums.ts';
import { DatabaseService } from '../../../shared/database/database.service.ts';

export interface MembershipSummary {
  tenantId: string;
  role: MembershipRole;
}

@Injectable()
export class MembershipsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  listForUser(userId: string): Promise<MembershipSummary[]> {
    return this.database.withUser(userId, (tx) =>
      tx.membership.findMany({
        where: { userId },
        select: { tenantId: true, role: true },
        orderBy: { createdAt: 'asc' },
      }),
    );
  }
}
