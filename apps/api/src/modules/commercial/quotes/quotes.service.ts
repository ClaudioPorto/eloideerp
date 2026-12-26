import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import type { AuditAction } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate, toDbDate } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import {
  ContactsService,
  type ContactSummary,
  type NewSale,
  SalesService,
} from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { StockService } from '../products/stock.service.ts';
import { lineTotal, type QuoteLine, quoteTotal } from './quote-total.ts';

export type QuoteStatus = 'OPEN' | 'APPROVED' | 'DECLINED';

export interface QuoteChange {
  contactId: string;
  issueDate: string;
  validUntil: string | null;
  discount: Prisma.Decimal;
  notes: string | null;
  /** Com `productId`, a venda baixa o estoque do produto. */
  items: (QuoteLine & { description: string; productId: string | null })[];
}

export interface NewQuote extends QuoteChange {
  id: string;
}

interface Target {
  tenantId: string;
  companyId: string;
  userId: string;
}

const WITH_ITEMS = { items: { orderBy: { position: 'asc' } } } satisfies Prisma.QuoteInclude;

type QuoteWithItems = Prisma.QuoteGetPayload<{ include: typeof WITH_ITEMS }>;

const BY_STATUS: Record<QuoteStatus, Prisma.QuoteWhereInput> = {
  OPEN: { approvedAt: null, declinedAt: null },
  APPROVED: { approvedAt: { not: null } },
  DECLINED: { declinedAt: { not: null } },
};

/** Quantos a lista mostra, dos mais novos para os mais antigos. */
const LIST_LIMIT = 1000;

@Injectable()
export class QuotesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(SalesService) private readonly sales: SalesService,
    @Inject(StockService) private readonly stock: StockService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  list(tenantId: string, companyId: string, status: QuoteStatus) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const quotes = await tx.quote.findMany({
        where: { tenantId, companyId, ...BY_STATUS[status] },
        include: WITH_ITEMS,
        orderBy: { number: 'desc' },
        take: LIST_LIMIT,
      });
      return this.#toViews(tx, tenantId, quotes);
    });
  }

  get(tenantId: string, companyId: string, id: string) {
    return this.database.withTenant(tenantId, async (tx) =>
      this.#toView(tx, await requireQuote(tx, { tenantId, companyId }, id)),
    );
  }

  /** Repetir o pedido com o mesmo `id` e os mesmos dados devolve o orçamento já gravado. */
  create(target: Target, { id, items, ...data }: NewQuote) {
    const { tenantId, companyId, userId } = target;
    return retryOnDuplicate('Quote', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await this.companies.requireCompany(tx, tenantId, companyId);
        const existing = await tx.quote.findUnique({
          where: { tenantId_id: { tenantId, id } },
          include: WITH_ITEMS,
        });
        if (existing) {
          if (existing.companyId === companyId && isSame(existing, { ...data, items })) {
            return this.#toView(tx, existing);
          }
          throw new ConflictException(
            'Este orçamento já foi gravado com outros dados. Atualize a página para conferir.',
          );
        }
        await this.contacts.requireActive(tx, tenantId, companyId, data.contactId, 'customer');
        await requireProducts(tx, target, items);
        await tx.quote.create({
          data: {
            ...toRow(data),
            tenantId,
            id,
            companyId,
            number: await nextNumber(tx, tenantId, companyId),
            createdBy: userId,
          },
        });
        await createItems(tx, tenantId, id, items);
        return this.#finish(tx, target, id, 'QUOTE_CREATED');
      }),
    );
  }

  /** Só enquanto está aberto: o que o cliente aprovou não muda. */
  change(target: Target, id: string, { items, ...data }: QuoteChange) {
    const { tenantId, companyId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      const quote = await lockQuote(tx, target, id);
      if (isSame(quote, { ...data, items })) return this.#toView(tx, quote);
      requireOpen(quote);
      if (quote.contactId !== data.contactId) {
        await this.contacts.requireActive(tx, tenantId, companyId, data.contactId, 'customer');
      }
      await requireProducts(tx, target, items);
      await tx.quote.update({ where: { tenantId_id: { tenantId, id } }, data: toRow(data) });
      await tx.quoteItem.deleteMany({ where: { tenantId, quoteId: id } });
      await createItems(tx, tenantId, id, items);
      return this.#finish(tx, target, id, 'QUOTE_CHANGED');
    });
  }

  /**
   * O cliente aprovou: registra a venda no Financeiro, na mesma transação. Repetir o pedido com o
   * mesmo `id` de venda não vende de novo.
   */
  approve(target: Target, id: string, sale: NewSale) {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      const quote = await lockQuote(tx, target, id);
      if (quote.approvedAt && (quote.saleEntryId ?? quote.saleTitleId) === sale.id) {
        return this.#toView(tx, quote);
      }
      requireOpen(quote);
      const recorded = await this.sales.record(tx, target, sale, {
        contactId: quote.contactId,
        amount: quoteTotal(quote.items, quote.discount),
        description: `Venda do orçamento ${quote.number}`,
      });
      await tx.quote.update({
        where: { tenantId_id: { tenantId, id } },
        data: {
          approvedAt: new Date(),
          saleDate: toDbDate(sale.saleDate),
          ...('entryId' in recorded
            ? { saleEntryId: recorded.entryId }
            : { saleTitleId: recorded.titleId }),
        },
      });
      await this.stock.sell(
        tx,
        target,
        id,
        quote.items.flatMap(({ productId, quantity }) =>
          productId ? [{ productId, quantity }] : [],
        ),
      );
      return this.#finish(tx, target, id, 'QUOTE_APPROVED');
    });
  }

  /** O cliente não quis. Repetir não muda nada. */
  decline(target: Target, id: string) {
    return this.#toggle(target, id, 'QUOTE_DECLINED');
  }

  /** Volta a esperar a resposta do cliente. Repetir não muda nada. */
  reopen(target: Target, id: string) {
    return this.#toggle(target, id, 'QUOTE_REOPENED');
  }

  #toggle(target: Target, id: string, action: 'QUOTE_DECLINED' | 'QUOTE_REOPENED') {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      const quote = await lockQuote(tx, target, id);
      if (quote.approvedAt) throw alreadySold();
      const declinedAt = action === 'QUOTE_DECLINED' ? new Date() : null;
      if (!quote.declinedAt === !declinedAt) return this.#toView(tx, quote);
      await tx.quote.update({ where: { tenantId_id: { tenantId, id } }, data: { declinedAt } });
      return this.#finish(tx, target, id, action);
    });
  }

  async #finish(tx: TenantTransaction, target: Target, id: string, action: AuditAction) {
    const { tenantId, userId } = target;
    await this.audit.record(tx, { tenantId, userId, action, subjectId: id });
    return this.#toView(tx, await requireQuote(tx, target, id));
  }

  async #toView(tx: TenantTransaction, quote: QuoteWithItems) {
    const [view] = await this.#toViews(tx, quote.tenantId, [quote]);
    return view!;
  }

  async #toViews(tx: TenantTransaction, tenantId: string, quotes: QuoteWithItems[]) {
    const ids = quotes.map(({ contactId }) => contactId);
    const contacts = await this.contacts.summaries(tx, tenantId, ids);
    return quotes.map((quote) => toView(quote, contacts.get(quote.contactId)!));
  }
}

const alreadySold = () => new ConflictException('Este orçamento já virou uma venda.');

function requireOpen({ approvedAt, declinedAt }: QuoteWithItems) {
  if (approvedAt) throw alreadySold();
  if (declinedAt) {
    throw new ConflictException('Este orçamento foi recusado. Reabra-o antes de continuar.');
  }
}

async function requireQuote(
  tx: TenantTransaction,
  { tenantId, companyId }: Omit<Target, 'userId'>,
  id: string,
) {
  const quote = await tx.quote.findFirst({
    where: { tenantId, companyId, id },
    include: WITH_ITEMS,
  });
  if (!quote) throw new NotFoundException('Orçamento não encontrado.');
  return quote;
}

/** Duas respostas ao mesmo tempo esperam uma pela outra. */
async function lockQuote(tx: TenantTransaction, target: Target, id: string) {
  await tx.$queryRaw`
    SELECT id FROM quote
    WHERE tenant_id = ${target.tenantId}::uuid AND id = ${id}::uuid FOR UPDATE`;
  return requireQuote(tx, target, id);
}

/** Dois orçamentos criados juntos esperam um pelo outro, e não ficam com o mesmo número. */
async function nextNumber(tx: TenantTransaction, tenantId: string, companyId: string) {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${`quote_number:${tenantId}:${companyId.toLowerCase()}`}, 0))`;
  const { _max } = await tx.quote.aggregate({
    where: { tenantId, companyId },
    _max: { number: true },
  });
  return (_max.number ?? 0) + 1;
}

/** Um produto arquivado continua valendo: o orçamento pode ter sido copiado de outro. */
async function requireProducts(
  tx: TenantTransaction,
  { tenantId, companyId }: Target,
  items: QuoteChange['items'],
) {
  const ids = [...new Set(items.flatMap(({ productId }) => productId?.toLowerCase() ?? []))];
  const found = await tx.product.count({ where: { tenantId, companyId, id: { in: ids } } });
  if (found < ids.length) throw new NotFoundException('Produto ou serviço não encontrado.');
}

const createItems = (
  tx: TenantTransaction,
  tenantId: string,
  quoteId: string,
  items: QuoteChange['items'],
) =>
  tx.quoteItem.createMany({
    data: items.map((item, index) => ({ ...item, tenantId, quoteId, position: index + 1 })),
  });

const toRow = ({ issueDate, validUntil, ...data }: Omit<QuoteChange, 'items'>) => ({
  ...data,
  issueDate: toDbDate(issueDate),
  validUntil: validUntil === null ? null : toDbDate(validUntil),
});

const dateOrNull = (date: Date | null) => date && fromDbDate(date);

const isSame = (quote: QuoteWithItems, data: QuoteChange): boolean =>
  quote.contactId === data.contactId &&
  fromDbDate(quote.issueDate) === data.issueDate &&
  dateOrNull(quote.validUntil) === data.validUntil &&
  quote.discount.equals(data.discount) &&
  quote.notes === data.notes &&
  quote.items.length === data.items.length &&
  quote.items.every((item, index) => {
    const { description, productId, quantity, unitPrice } = data.items[index]!;
    return (
      item.description === description &&
      item.productId === (productId?.toLowerCase() ?? null) &&
      item.quantity.equals(quantity) &&
      item.unitPrice.equals(unitPrice)
    );
  });

function toView(quote: QuoteWithItems, contact: ContactSummary) {
  const status: QuoteStatus = quote.approvedAt
    ? 'APPROVED'
    : quote.declinedAt
      ? 'DECLINED'
      : 'OPEN';
  return {
    id: quote.id,
    number: quote.number,
    status,
    contact,
    issueDate: fromDbDate(quote.issueDate),
    validUntil: dateOrNull(quote.validUntil),
    discount: moneyToJson(quote.discount),
    notes: quote.notes,
    items: quote.items.map((item) => ({
      description: item.description,
      productId: item.productId,
      quantity: item.quantity.toFixed(),
      unitPrice: moneyToJson(item.unitPrice),
      total: moneyToJson(lineTotal(item)),
    })),
    total: moneyToJson(quoteTotal(quote.items, quote.discount)),
    sale: quote.saleDate && {
      entryId: quote.saleEntryId,
      titleId: quote.saleTitleId,
      date: fromDbDate(quote.saleDate),
    },
  };
}
