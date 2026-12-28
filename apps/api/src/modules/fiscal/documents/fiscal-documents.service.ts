import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import type { AuditAction, FiscalDocumentKind } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { isUniqueViolation, retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate, toDbDate } from '../../../shared/time/civil-date.ts';
import {
  lineTotal,
  ProductsService,
  type QuoteLine,
  QuotesService,
  quoteTotal,
} from '../../commercial/index.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { ContactsService, type ContactSummary } from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { readAccessKey } from './access-key.ts';
import { pendingOf } from './pending.ts';

export type DocumentStatus = 'DRAFT' | 'ISSUED' | 'CANCELLED';

export interface DocumentChange {
  kind: FiscalDocumentKind;
  contactId: string | null;
  competenceDate: string;
  serviceCode: string | null;
  discount: Prisma.Decimal;
  notes: string | null;
  items: (QuoteLine & { description: string; productId: string | null })[];
}

export interface NewDocument extends DocumentChange {
  id: string;
  quoteId: string | null;
}

export interface Issue {
  accessKey: string;
  issuedOn: string;
}

interface Target {
  tenantId: string;
  companyId: string;
  userId: string;
}

const WITH_ITEMS = {
  items: { orderBy: { position: 'asc' } },
} satisfies Prisma.FiscalDocumentInclude;

type DocumentWithItems = Prisma.FiscalDocumentGetPayload<{ include: typeof WITH_ITEMS }>;

/** Quantas a lista mostra, das mais novas para as mais antigas. */
const LIST_LIMIT = 1000;

/**
 * Notas fiscais preparadas no sistema. Nada aqui é enviado ao governo: a pessoa emite no portal
 * oficial e registra a chave da nota.
 */
@Injectable()
export class FiscalDocumentsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(ProductsService) private readonly products: ProductsService,
    @Inject(QuotesService) private readonly quotes: QuotesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Menos as descartadas. */
  list(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const documents = await tx.fiscalDocument.findMany({
        where: { tenantId, companyId, discardedAt: null },
        include: WITH_ITEMS,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: LIST_LIMIT,
      });
      return this.#toViews(tx, tenantId, documents);
    });
  }

  get(tenantId: string, companyId: string, id: string) {
    return this.database.withTenant(tenantId, async (tx) =>
      this.#toView(tx, await requireDocument(tx, { tenantId, companyId }, id)),
    );
  }

  /** Repetir o pedido com o mesmo `id` e os mesmos dados devolve a nota já gravada. */
  create(target: Target, { id, quoteId, items, ...data }: NewDocument) {
    const { tenantId, companyId, userId } = target;
    return retryOnDuplicate('FiscalDocument', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await this.companies.requireCompany(tx, tenantId, companyId);
        const existing = await tx.fiscalDocument.findUnique({
          where: { tenantId_id: { tenantId, id } },
          include: WITH_ITEMS,
        });
        if (existing) {
          const isRepeated =
            existing.companyId === companyId &&
            existing.quoteId === quoteId &&
            isSame(existing, { ...data, items });
          if (isRepeated) return this.#toView(tx, existing);
          throw new ConflictException(
            'Esta nota já foi gravada com outros dados. Atualize a página para conferir.',
          );
        }
        if (quoteId) await this.quotes.requireSold(tx, tenantId, companyId, quoteId);
        if (data.contactId) await this.#requireCustomer(tx, target, data.contactId);
        await this.#requireKind(tx, target, data.kind, items);
        await tx.fiscalDocument.create({
          data: { ...toRow(data), tenantId, id, companyId, quoteId, createdBy: userId },
        });
        await createItems(tx, tenantId, id, items);
        return this.#finish(tx, target, id, 'FISCAL_DOCUMENT_CREATED');
      }),
    );
  }

  /** Só enquanto é rascunho: a nota emitida é a que está no governo. */
  change(target: Target, id: string, { items, ...data }: DocumentChange) {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      const document = await lockDocument(tx, target, id);
      if (isSame(document, { ...data, items })) return this.#toView(tx, document);
      requireDraft(document);
      if (data.contactId && data.contactId !== document.contactId) {
        await this.#requireCustomer(tx, target, data.contactId);
      }
      await this.#requireKind(tx, target, data.kind, items);
      await tx.fiscalDocument.update({
        where: { tenantId_id: { tenantId, id } },
        data: toRow(data),
      });
      await tx.fiscalDocumentItem.deleteMany({ where: { tenantId, documentId: id } });
      await createItems(tx, tenantId, id, items);
      return this.#finish(tx, target, id, 'FISCAL_DOCUMENT_CHANGED');
    });
  }

  /** O rascunho some das listas. Repetir não muda nada. */
  async discard(target: Target, id: string): Promise<void> {
    const { tenantId, companyId } = target;
    await this.database.withTenant(tenantId, async (tx) => {
      await lockRow(tx, tenantId, id);
      const document = await tx.fiscalDocument.findFirst({ where: { tenantId, companyId, id } });
      if (!document) throw notFound();
      if (document.discardedAt) return;
      requireDraft(document);
      await tx.fiscalDocument.update({
        where: { tenantId_id: { tenantId, id } },
        data: { discardedAt: new Date() },
      });
      await this.#record(tx, target, id, 'FISCAL_DOCUMENT_DISCARDED');
    });
  }

  /**
   * Guarda a chave da nota que a pessoa emitiu no portal do governo. Registrar de novo corrige a
   * chave ou a data. O sistema confere a forma da chave, mas não consulta o governo.
   */
  async issue(target: Target, id: string, { accessKey, issuedOn }: Issue) {
    const { tenantId, companyId } = target;
    try {
      return await this.database.withTenant(tenantId, async (tx) => {
        const document = await lockDocument(tx, target, id);
        if (document.accessKey === accessKey && dateOrNull(document.issuedOn) === issuedOn) {
          return this.#toView(tx, document);
        }
        if (document.cancelledOn) {
          throw new ConflictException('Esta nota está cancelada. Desfaça o cancelamento antes.');
        }
        const key = readAccessKey(document.kind, accessKey);
        if (!key) {
          throw new BadRequestException(
            'Esta chave não é de uma nota deste tipo. Confira se copiou todos os números.',
          );
        }
        if (!(await this.companies.hasCnpj(tx, tenantId, companyId, key.cnpj))) {
          throw new BadRequestException('Esta chave é de uma nota emitida por outro CNPJ.');
        }
        if (key.month !== issuedOn.slice(0, 7)) {
          const [year, month] = key.month.split('-');
          throw new BadRequestException(
            `Pela chave, a nota foi emitida em ${month}/${year}. Confira a data.`,
          );
        }
        await tx.fiscalDocument.update({
          where: { tenantId_id: { tenantId, id } },
          data: { accessKey, issuedOn: toDbDate(issuedOn) },
        });
        return this.#finish(tx, target, id, 'FISCAL_DOCUMENT_ISSUED');
      });
    } catch (error) {
      if (!isUniqueViolation(error, 'FiscalDocument')) throw error;
      throw new ConflictException('Esta chave já está registrada em outra nota.');
    }
  }

  /** Registra que a pessoa cancelou a nota no governo; `null` desfaz o registro. */
  cancel(target: Target, id: string, cancelledOn: string | null) {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      const document = await lockDocument(tx, target, id);
      if (dateOrNull(document.cancelledOn) === cancelledOn) return this.#toView(tx, document);
      if (!document.issuedOn) {
        throw new ConflictException('Esta nota ainda não foi emitida. Descarte o rascunho.');
      }
      if (cancelledOn !== null && cancelledOn < fromDbDate(document.issuedOn)) {
        throw new BadRequestException('O cancelamento não pode ser antes da emissão.');
      }
      await tx.fiscalDocument.update({
        where: { tenantId_id: { tenantId, id } },
        data: { cancelledOn: cancelledOn === null ? null : toDbDate(cancelledOn) },
      });
      const action = cancelledOn ? 'CANCELLED' : 'CANCELLATION_UNDONE';
      return this.#finish(tx, target, id, `FISCAL_DOCUMENT_${action}`);
    });
  }

  #requireCustomer(tx: TenantTransaction, { tenantId, companyId }: Target, id: string) {
    return this.contacts.requireActive(tx, tenantId, companyId, id, 'customer');
  }

  /** Serviço vai na NFS-e, e produto, na NF-e ou na NFC-e. */
  async #requireKind(
    tx: TenantTransaction,
    { tenantId, companyId }: Target,
    kind: FiscalDocumentKind,
    items: DocumentChange['items'],
  ) {
    const ids = items.flatMap(({ productId }) => productId ?? []);
    const kinds = await this.products.kindsOf(tx, tenantId, companyId, ids);
    const wrong = kind === 'NFSE' ? 'PRODUCT' : 'SERVICE';
    if (kinds.has(wrong)) {
      throw new BadRequestException(
        kind === 'NFSE'
          ? 'A nota de serviço não leva produtos. Faça outra nota para eles.'
          : 'A nota de produto não leva serviços. Faça outra nota para eles.',
      );
    }
  }

  #record(tx: TenantTransaction, target: Target, subjectId: string, action: AuditAction) {
    const { tenantId, userId } = target;
    return this.audit.record(tx, { tenantId, userId, action, subjectId });
  }

  async #finish(tx: TenantTransaction, target: Target, id: string, action: AuditAction) {
    await this.#record(tx, target, id, action);
    return this.#toView(tx, await requireDocument(tx, target, id));
  }

  async #toView(tx: TenantTransaction, document: DocumentWithItems) {
    const [view] = await this.#toViews(tx, document.tenantId, [document]);
    return view!;
  }

  async #toViews(tx: TenantTransaction, tenantId: string, documents: DocumentWithItems[]) {
    const ids = documents.flatMap(({ contactId }) => contactId ?? []);
    const contacts = await this.contacts.summaries(tx, tenantId, ids);
    return documents.map((document) =>
      toView(document, document.contactId ? contacts.get(document.contactId)! : null),
    );
  }
}

const notFound = () => new NotFoundException('Nota fiscal não encontrada.');

function requireDraft({ issuedOn }: { issuedOn: Date | null }) {
  if (issuedOn) throw new ConflictException('Esta nota já foi emitida e não pode mudar.');
}

async function requireDocument(
  tx: TenantTransaction,
  { tenantId, companyId }: Omit<Target, 'userId'>,
  id: string,
) {
  const document = await tx.fiscalDocument.findFirst({
    where: { tenantId, companyId, id, discardedAt: null },
    include: WITH_ITEMS,
  });
  if (!document) throw notFound();
  return document;
}

/** Duas mudanças ao mesmo tempo esperam uma pela outra. */
const lockRow = (tx: TenantTransaction, tenantId: string, id: string) => tx.$queryRaw`
  SELECT id FROM fiscal_document
  WHERE tenant_id = ${tenantId}::uuid AND id = ${id}::uuid FOR UPDATE`;

async function lockDocument(tx: TenantTransaction, target: Target, id: string) {
  await lockRow(tx, target.tenantId, id);
  return requireDocument(tx, target, id);
}

const createItems = (
  tx: TenantTransaction,
  tenantId: string,
  documentId: string,
  items: DocumentChange['items'],
) =>
  tx.fiscalDocumentItem.createMany({
    data: items.map((item, index) => ({ ...item, tenantId, documentId, position: index + 1 })),
  });

const toRow = ({ competenceDate, ...data }: Omit<DocumentChange, 'items'>) => ({
  ...data,
  competenceDate: toDbDate(competenceDate),
});

const dateOrNull = (date: Date | null) => date && fromDbDate(date);

const isSame = (document: DocumentWithItems, data: DocumentChange): boolean =>
  document.kind === data.kind &&
  document.contactId === data.contactId &&
  fromDbDate(document.competenceDate) === data.competenceDate &&
  document.serviceCode === data.serviceCode &&
  document.discount.equals(data.discount) &&
  document.notes === data.notes &&
  document.items.length === data.items.length &&
  document.items.every((item, index) => {
    const { description, productId, quantity, unitPrice } = data.items[index]!;
    return (
      item.description === description &&
      item.productId === productId &&
      item.quantity.equals(quantity) &&
      item.unitPrice.equals(unitPrice)
    );
  });

function toView(document: DocumentWithItems, contact: ContactSummary | null) {
  const { id, kind, quoteId, serviceCode, notes, accessKey, items, discount } = document;
  const status: DocumentStatus = document.cancelledOn
    ? 'CANCELLED'
    : document.issuedOn
      ? 'ISSUED'
      : 'DRAFT';
  return {
    ...{ id, kind, status, contact, quoteId, serviceCode, notes, accessKey },
    competenceDate: fromDbDate(document.competenceDate),
    discount: moneyToJson(discount),
    items: items.map((item) => ({
      description: item.description,
      productId: item.productId,
      quantity: item.quantity.toFixed(),
      unitPrice: moneyToJson(item.unitPrice),
      total: moneyToJson(lineTotal(item)),
    })),
    total: moneyToJson(quoteTotal(items, discount)),
    pending: status === 'DRAFT' ? pendingOf({ kind, serviceCode, contact }) : [],
    number: accessKey && (readAccessKey(kind, accessKey)?.number ?? null),
    issuedOn: dateOrNull(document.issuedOn),
    cancelledOn: dateOrNull(document.cancelledOn),
    createdAt: document.createdAt.toISOString(),
  };
}
