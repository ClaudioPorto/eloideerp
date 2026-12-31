import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate, monthRange, toDbDate } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { AuditService } from '../../platform/index.ts';
import { AccountsService } from '../accounts/accounts.service.ts';
import type { CompanyTarget } from '../registry.ts';

export interface NewTransfer {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  amount: Prisma.Decimal;
  transferDate: string;
}

const RELATED = {
  from: { select: { id: true, name: true } },
  to: { select: { id: true, name: true } },
  reversal: { select: { reason: true, createdAt: true } },
} satisfies Prisma.FinancialTransferInclude;

type TransferWithRelated = Prisma.FinancialTransferGetPayload<{ include: typeof RELATED }>;

@Injectable()
export class TransfersService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Transferências do mês (AAAA-MM), com as estornadas. */
  listMonth(tenantId: string, companyId: string, month: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const transfers = await tx.financialTransfer.findMany({
        where: { tenantId, companyId, transferDate: monthRange(month) },
        include: RELATED,
        orderBy: [{ transferDate: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      });
      return transfers.map(toView);
    });
  }

  /** Repetir o pedido com o mesmo `id` e os mesmos dados devolve a transferência já gravada. */
  create(target: CompanyTarget, data: NewTransfer) {
    return retryOnDuplicate('FinancialTransfer', () =>
      this.database.withTenant(target.tenantId, (tx) => this.createIn(tx, target, data)),
    );
  }

  /** Como `create`, dentro de uma transação já aberta. */
  async createIn(tx: TenantTransaction, target: CompanyTarget, data: NewTransfer) {
    const { tenantId, companyId, userId } = target;
    await this.companies.requireCompany(tx, tenantId, companyId);
    const existing = await tx.financialTransfer.findUnique({
      where: { tenantId_id: { tenantId, id: data.id } },
      include: RELATED,
    });
    if (existing) {
      if (existing.companyId === companyId && isSame(existing, data)) return toView(existing);
      throw new ConflictException(
        'Esta transferência já foi gravada com outros dados. Atualize a página para conferir.',
      );
    }
    for (const id of [data.fromAccountId, data.toAccountId]) {
      await this.accounts.requireUsable(tx, target, id, data.transferDate, 'A transferência');
    }
    const transfer = await tx.financialTransfer.create({
      data: {
        ...data,
        tenantId,
        companyId,
        transferDate: toDbDate(data.transferDate),
        createdBy: userId,
      },
      include: RELATED,
    });
    await this.audit.record(tx, {
      tenantId,
      userId,
      action: 'FINANCIAL_TRANSFER_CREATED',
      subjectId: transfer.id,
    });
    return toView(transfer);
  }

  /** Estornar de novo não muda nada e devolve o primeiro estorno. */
  reverse({ tenantId, companyId, userId }: CompanyTarget, id: string, reason: string) {
    return retryOnDuplicate('FinancialTransferReversal', () =>
      this.database.withTenant(tenantId, async (tx) => {
        const transfer = await tx.financialTransfer.findFirst({
          where: { tenantId, companyId, id },
          include: RELATED,
        });
        if (!transfer) throw new NotFoundException('Transferência não encontrada.');
        if (transfer.reversal) return toView(transfer);
        const reversal = await tx.financialTransferReversal.create({
          data: { tenantId, transferId: id, reason, createdBy: userId },
        });
        await this.audit.record(tx, {
          tenantId,
          userId,
          action: 'FINANCIAL_TRANSFER_REVERSED',
          subjectId: id,
        });
        return toView({ ...transfer, reversal });
      }),
    );
  }
}

function isSame(transfer: TransferWithRelated, data: NewTransfer): boolean {
  return (
    transfer.fromAccountId === data.fromAccountId &&
    transfer.toAccountId === data.toAccountId &&
    transfer.amount.equals(data.amount) &&
    fromDbDate(transfer.transferDate) === data.transferDate
  );
}

function toView(transfer: TransferWithRelated) {
  return {
    id: transfer.id,
    amount: moneyToJson(transfer.amount),
    transferDate: fromDbDate(transfer.transferDate),
    from: transfer.from,
    to: transfer.to,
    reversal: transfer.reversal && {
      reason: transfer.reversal.reason,
      createdAt: transfer.reversal.createdAt.toISOString(),
    },
  };
}
