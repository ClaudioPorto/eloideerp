import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../shared/database/errors.ts';
import { AuditService } from '../platform/index.ts';

interface Actor {
  tenantId: string;
  userId: string;
}

@Injectable()
export class DeletionRequestService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Quando o pedido aberto foi feito, ou nulo se não houver um. */
  async current(tenantId: string): Promise<Date | null> {
    const open = await this.database.withTenant(tenantId, (tx) =>
      tx.deletionRequest.findFirst({
        where: { tenantId, cancelledAt: null },
        select: { requestedAt: true },
      }),
    );
    return open?.requestedAt ?? null;
  }

  /** Registra o pedido. Repetir não cria outro nem muda a data do primeiro. */
  request({ tenantId, userId }: Actor): Promise<void> {
    return retryOnDuplicate('DeletionRequest', () =>
      this.database.withTenant(tenantId, async (tx) => {
        const open = await tx.deletionRequest.count({ where: { tenantId, cancelledAt: null } });
        if (open) return;
        const id = randomUUID();
        await tx.deletionRequest.create({ data: { tenantId, id, requestedBy: userId } });
        await this.audit.record(tx, {
          tenantId,
          userId,
          action: 'DELETION_REQUESTED',
          subjectId: id,
        });
      }),
    );
  }

  /** Desfaz o pedido aberto, se houver. */
  cancel({ tenantId, userId }: Actor): Promise<void> {
    return this.database.withTenant(tenantId, async (tx) => {
      const cancelled = await tx.deletionRequest.updateManyAndReturn({
        where: { tenantId, cancelledAt: null },
        data: { cancelledBy: userId, cancelledAt: new Date() },
        select: { id: true },
      });
      for (const { id } of cancelled) {
        await this.audit.record(tx, {
          tenantId,
          userId,
          action: 'DELETION_REQUEST_CANCELLED',
          subjectId: id,
        });
      }
    });
  }
}
