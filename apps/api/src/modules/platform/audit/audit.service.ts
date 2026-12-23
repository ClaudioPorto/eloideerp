import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { AuditAction } from '../../../generated/prisma/enums.ts';
import type { TenantTransaction } from '../../../shared/database/database.service.ts';
import { currentRequestId } from '../../../shared/http/request-id.ts';

export interface AuditEntry {
  tenantId: string;
  userId: string;
  action: AuditAction;
  /** Registro afetado. Não inclua dados pessoais: o identificador basta. */
  subjectId: string;
}

@Injectable()
export class AuditService {
  /** Recebe a transação da ação: sem registro não há ação, e vice-versa. */
  async record(tx: TenantTransaction, entry: AuditEntry): Promise<void> {
    await tx.auditEvent.create({
      data: { ...entry, id: randomUUID(), requestId: currentRequestId() },
    });
  }
}
