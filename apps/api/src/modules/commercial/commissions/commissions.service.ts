import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate } from '../../../shared/time/civil-date.ts';
import {
  type CompanyTarget,
  ContactsService,
  type NewPurchase,
  SalesService,
} from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { commissionOf } from './commission.ts';

/** `expense.amount` é o total que a pessoa viu: se a conta mudou, o pagamento é recusado. */
export interface NewCommissionPayment {
  id: string;
  /** Serviços que o pagamento inclui, sem repetir. */
  appointmentIds: string[];
  expense: NewPurchase;
}

const LIST_LIMIT = 100;
const MAX_DESCRIPTION = 140;

const SERVICE = {
  select: {
    id: true,
    title: true,
    date: true,
    amount: true,
    commissionRate: true,
    contact: { select: { id: true, name: true } },
  },
} satisfies Prisma.AppointmentDefaultArgs;

type PaymentRow = Prisma.CommissionPaymentGetPayload<object>;

/**
 * Comissão dos serviços concluídos na agenda. O serviço guarda o valor e o percentual; aqui eles são
 * somados e pagos, e o pagamento vira uma despesa do Financeiro.
 */
@Injectable()
export class CommissionsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(SalesService) private readonly sales: SalesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** O que falta pagar ao colaborador e os últimos pagamentos, com os desfeitos. */
  get(tenantId: string, companyId: string, collaboratorId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.contacts.requireCollaborator(tx, tenantId, companyId, collaboratorId);
      const unpaid = {
        ...{ tenantId, companyId, collaboratorId },
        ...{ status: 'DONE', commissionRate: { not: null }, commissionPaymentId: null },
      } satisfies Prisma.AppointmentWhereInput;
      const services = await tx.appointment.findMany({
        where: { ...unpaid, amount: { not: null } },
        ...SERVICE,
        orderBy: [{ date: 'asc' }, { startMinute: 'asc' }, { id: 'asc' }],
      });
      const withoutAmount = await tx.appointment.count({ where: { ...unpaid, amount: null } });
      const payments = await tx.commissionPayment.findMany({
        where: { tenantId, companyId, collaboratorId },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: LIST_LIMIT,
      });
      const pending = services.map(({ amount, commissionRate, date, ...service }) => ({
        ...service,
        date: fromDbDate(date),
        amount: moneyToJson(amount!),
        rate: commissionRate!.toFixed(),
        commission: moneyToJson(commissionOf(amount!, commissionRate!)),
      }));
      return {
        pending,
        total: moneyToJson(totalOf(services)),
        withoutAmount,
        payments: payments.map(toView),
      };
    });
  }

  /** Repetir o pedido com o mesmo `id` devolve o pagamento já gravado. */
  pay(target: CompanyTarget, collaboratorId: string, data: NewCommissionPayment) {
    return retryOnDuplicate('CommissionPayment', () =>
      this.database.withTenant(target.tenantId, (tx) =>
        this.#pay(tx, target, collaboratorId, data),
      ),
    );
  }

  async #pay(
    tx: TenantTransaction,
    target: CompanyTarget,
    collaboratorId: string,
    { id, appointmentIds, expense }: NewCommissionPayment,
  ) {
    const { tenantId, companyId, userId } = target;
    const { name } = await this.contacts.requireCollaborator(
      tx,
      tenantId,
      companyId,
      collaboratorId,
    );
    // Bloqueia os serviços antes de tudo: dois pagamentos ao mesmo tempo não incluem o mesmo, e um
    // pedido repetido já encontra o primeiro gravado.
    await tx.$queryRaw`
      SELECT id FROM appointment
      WHERE tenant_id = ${tenantId}::uuid AND id = ANY(${appointmentIds}::uuid[])
      ORDER BY id FOR UPDATE`;
    const existing = await tx.commissionPayment.findUnique({
      where: { tenantId_id: { tenantId, id } },
    });
    if (existing) {
      const isSame =
        existing.companyId === companyId &&
        existing.collaboratorId === collaboratorId &&
        existing.amount.equals(expense.amount) &&
        (existing.expenseEntryId ?? existing.expenseTitleId) === expense.id.toLowerCase();
      if (isSame) return toView(existing);
      throw new ConflictException(
        'Este pagamento já foi gravado com outros dados. Atualize a página para conferir.',
      );
    }
    const services = await tx.appointment.findMany({
      where: {
        ...{ tenantId, companyId, collaboratorId, id: { in: appointmentIds }, status: 'DONE' },
        ...{ amount: { not: null }, commissionRate: { not: null }, commissionPaymentId: null },
      },
      ...SERVICE,
    });
    const total = totalOf(services);
    if (services.length < appointmentIds.length || !total.equals(expense.amount)) {
      throw new ConflictException(
        'As comissões mudaram desde que você abriu a tela. Atualize a página e confira o valor.',
      );
    }
    const recorded = await this.sales.recordPurchase(tx, target, expense, {
      contactId: collaboratorId,
      description: `Comissão de ${name}`.slice(0, MAX_DESCRIPTION),
    });
    const payment = await tx.commissionPayment.create({
      data: {
        ...{ tenantId, id, companyId, collaboratorId, amount: total, createdBy: userId },
        services: services.length,
        ...('entryId' in recorded
          ? { expenseEntryId: recorded.entryId }
          : { expenseTitleId: recorded.titleId }),
      },
    });
    await tx.appointment.updateMany({
      where: { tenantId, id: { in: appointmentIds } },
      data: { commissionPaymentId: id },
    });
    await this.audit.record(tx, {
      tenantId,
      userId,
      action: 'COMMISSION_PAID',
      subjectId: id,
    });
    return toView(payment);
  }

  /** Desfaz a despesa, e os serviços voltam a esperar pagamento. Repetir não muda nada. */
  cancel(target: CompanyTarget, collaboratorId: string, id: string) {
    const { tenantId, companyId, userId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM commission_payment
        WHERE tenant_id = ${tenantId}::uuid AND id = ${id}::uuid FOR UPDATE`;
      const payment = await tx.commissionPayment.findFirst({
        where: { tenantId, companyId, collaboratorId, id },
      });
      if (!payment) throw new NotFoundException('Pagamento de comissão não encontrado.');
      if (payment.cancelledAt) return toView(payment);
      await this.sales.undo(
        tx,
        target,
        { entryId: payment.expenseEntryId, titleId: payment.expenseTitleId },
        'Pagamento de comissão desfeito',
      );
      await tx.appointment.updateMany({
        where: { tenantId, commissionPaymentId: id },
        data: { commissionPaymentId: null },
      });
      const cancelled = await tx.commissionPayment.update({
        where: { tenantId_id: { tenantId, id } },
        data: { cancelledAt: new Date() },
      });
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: 'COMMISSION_PAYMENT_CANCELLED',
        subjectId: id,
      });
      return toView(cancelled);
    });
  }
}

const totalOf = (
  services: { amount: Prisma.Decimal | null; commissionRate: Prisma.Decimal | null }[],
) =>
  services.reduce(
    (total, { amount, commissionRate }) => total.plus(commissionOf(amount!, commissionRate!)),
    new Prisma.Decimal(0),
  );

const toView = (payment: PaymentRow) => ({
  id: payment.id,
  services: payment.services,
  amount: moneyToJson(payment.amount),
  expense: { entryId: payment.expenseEntryId, titleId: payment.expenseTitleId },
  createdAt: payment.createdAt.toISOString(),
  cancelled: payment.cancelledAt !== null,
});
