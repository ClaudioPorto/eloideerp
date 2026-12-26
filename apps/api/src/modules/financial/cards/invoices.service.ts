import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate, toDbDate } from '../../../shared/time/civil-date.ts';
import { AuditService } from '../../platform/index.ts';
import { AccountsService } from '../accounts/accounts.service.ts';
import type { CompanyTarget } from '../registry.ts';
import { CardsService } from './cards.service.ts';
import { lockTitles } from '../titles/title-lock.ts';

/** `amount` é o total que a pessoa viu: se a fatura mudou, o pagamento é recusado. */
export interface NewInvoicePayment {
  id: string;
  dueDate: string;
  accountId: string;
  amount: Prisma.Decimal;
  paymentDate: string;
}

const RELATED = {
  entries: {
    select: { id: true, reversal: { select: { reason: true, createdAt: true } } },
    orderBy: { id: 'asc' },
  },
  edits: { select: { id: true }, take: 1 },
} satisfies Prisma.CardInvoicePaymentInclude;

type PaymentWithRelated = Prisma.CardInvoicePaymentGetPayload<{ include: typeof RELATED }>;

/**
 * A fatura é o conjunto das compras do cartão que vencem no mesmo dia. Pagar baixa todas de uma
 * vez, e só então o dinheiro sai da conta.
 */
@Injectable()
export class InvoicesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CardsService) private readonly cards: CardsService,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Repetir o pedido com o mesmo `id` e os mesmos dados não paga de novo. */
  pay(target: CompanyTarget, cardId: string, data: NewInvoicePayment) {
    const { tenantId, companyId, userId } = target;
    return retryOnDuplicate('CardInvoicePayment', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await this.cards.requireCard(tx, target, cardId);
        const purchases = await findPurchases(tx, target, cardId, data.dueDate);
        await lockTitles(
          tx,
          tenantId,
          purchases.map(({ id }) => id),
        );
        const existing = await tx.cardInvoicePayment.findUnique({
          where: { tenantId_id: { tenantId, id: data.id } },
          include: RELATED,
        });
        if (existing) {
          if (existing.cardId === cardId && isSame(existing, data)) return toView(existing);
          throw new ConflictException(
            'Este pagamento já foi gravado com outros dados. Atualize a página para conferir.',
          );
        }
        // Lê de novo: outro pagamento ou cancelamento pode ter terminado durante a espera.
        const open = await findPurchases(tx, target, cardId, data.dueDate);
        const total = open.reduce((sum, { amount }) => sum.plus(amount), new Prisma.Decimal(0));
        if (total.isZero()) throw new ConflictException('Esta fatura não tem valor em aberto.');
        if (!total.equals(data.amount)) {
          throw new ConflictException('A fatura mudou. Atualize a página e confira o novo total.');
        }
        const { accountId, paymentDate } = data;
        await this.accounts.requireUsable(tx, target, accountId, paymentDate, 'O pagamento');
        const dates = { paymentDate: toDbDate(paymentDate), createdBy: userId };
        await tx.cardInvoicePayment.create({
          data: { ...data, ...dates, tenantId, companyId, cardId, dueDate: toDbDate(data.dueDate) },
        });
        await tx.financialEntry.createMany({
          data: open.map(({ id, categoryId, kind, amount, description, competenceDate }) => ({
            tenantId,
            id: randomUUID(),
            companyId,
            accountId,
            categoryId,
            kind,
            amount,
            description,
            competenceDate,
            titleId: id,
            invoicePaymentId: data.id,
            ...dates,
          })),
        });
        await this.audit.record(tx, {
          tenantId,
          userId,
          action: 'CARD_INVOICE_PAID',
          subjectId: data.id,
        });
        return toView(await requirePayment(tx, target, cardId, data.id));
      }),
    );
  }

  /** Troca a conta de onde o dinheiro saiu, para a fatura inteira. Repetir não muda nada. */
  edit(target: CompanyTarget, cardId: string, id: string, accountId: string) {
    const { tenantId, userId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM card_invoice_payment
        WHERE tenant_id = ${tenantId}::uuid AND id = ${id}::uuid FOR UPDATE`;
      const payment = await requirePayment(tx, target, cardId, id);
      if (isReversed(payment)) throw new ConflictException('Este pagamento foi estornado.');
      if (payment.accountId === accountId) return toView(payment);
      const date = fromDbDate(payment.paymentDate);
      await this.accounts.requireUsable(tx, target, accountId, date, 'O pagamento');
      await tx.financialEdit.create({
        data: {
          tenantId,
          id: randomUUID(),
          invoicePaymentId: id,
          accountId: payment.accountId,
          createdBy: userId,
        },
      });
      // A chave estrangeira leva a conta nova às compras da fatura.
      await tx.cardInvoicePayment.update({
        where: { tenantId_id: { tenantId, id } },
        data: { accountId },
      });
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: 'CARD_INVOICE_PAYMENT_EDITED',
        subjectId: id,
      });
      return toView(await requirePayment(tx, target, cardId, id));
    });
  }

  /** Estorna o pagamento inteiro, e a fatura volta a ficar em aberto. Repetir não muda nada. */
  reverse(target: CompanyTarget, cardId: string, id: string, reason: string) {
    const { tenantId, userId } = target;
    return retryOnDuplicate('FinancialEntryReversal', () =>
      this.database.withTenant(tenantId, async (tx) => {
        const payment = await requirePayment(tx, target, cardId, id);
        if (isReversed(payment)) return toView(payment);
        await tx.financialEntryReversal.createMany({
          data: payment.entries.map((entry) => ({
            tenantId,
            entryId: entry.id,
            reason,
            createdBy: userId,
          })),
        });
        await this.audit.record(tx, {
          tenantId,
          userId,
          action: 'CARD_INVOICE_PAYMENT_REVERSED',
          subjectId: id,
        });
        return toView(await requirePayment(tx, target, cardId, id));
      }),
    );
  }
}

/** Compras em aberto da fatura. Elas são pagas inteiras; por isso, basta não haver baixa ativa. */
function findPurchases(
  tx: TenantTransaction,
  { tenantId, companyId }: CompanyTarget,
  cardId: string,
  dueDate: string,
) {
  return tx.financialTitle.findMany({
    where: {
      tenantId,
      companyId,
      cardId,
      dueDate: toDbDate(dueDate),
      cancellation: null,
      settlements: { none: { reversal: null } },
    },
  });
}

async function requirePayment(
  tx: TenantTransaction,
  { tenantId, companyId }: CompanyTarget,
  cardId: string,
  id: string,
) {
  const payment = await tx.cardInvoicePayment.findFirst({
    where: { tenantId, companyId, cardId, id },
    include: RELATED,
  });
  if (!payment) throw new NotFoundException('Pagamento não encontrado.');
  return payment;
}

/** As baixas são estornadas todas juntas; a primeira diz por todas. */
const isReversed = ({ entries }: PaymentWithRelated) => Boolean(entries[0]?.reversal);

const isSame = (payment: PaymentWithRelated, data: NewInvoicePayment): boolean =>
  // Depois de uma edição, a conta já não é a do primeiro pedido.
  (payment.edits.length > 0 || payment.accountId === data.accountId) &&
  payment.amount.equals(data.amount) &&
  fromDbDate(payment.dueDate) === data.dueDate &&
  fromDbDate(payment.paymentDate) === data.paymentDate;

function toView(payment: PaymentWithRelated) {
  const reversal = payment.entries[0]?.reversal;
  return {
    id: payment.id,
    dueDate: fromDbDate(payment.dueDate),
    accountId: payment.accountId,
    amount: moneyToJson(payment.amount),
    paymentDate: fromDbDate(payment.paymentDate),
    reversal: reversal
      ? { reason: reversal.reason, createdAt: reversal.createdAt.toISOString() }
      : null,
  };
}
