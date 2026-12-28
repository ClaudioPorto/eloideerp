import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import type { AuditAction, PurchaseInvoiceSource } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { isUniqueViolation, retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate, toDbDate } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import {
  type CompanyTarget,
  ContactsService,
  type NewPurchase,
  SalesService,
  type SupplierData,
} from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { ProductSuppliersService } from '../products/product-suppliers.service.ts';
import { ProductsService, type PurchasedProduct } from '../products/products.service.ts';
import { StockService } from '../products/stock.service.ts';
import { isWhole } from '../products/units.ts';
import { PurchaseOrdersService } from '../purchases/purchase-orders.service.ts';

export interface NewPurchaseInvoice {
  id: string;
  source: PurchaseInvoiceSource;
  accessKey: string | null;
  number: string | null;
  series: string | null;
  issueDate: string;
  total: Prisma.Decimal;
  supplier: InvoiceSupplier;
  /** Pedido em aberto que esta nota entrega. */
  purchaseOrderId: string | null;
  items: NewInvoiceItem[];
  /** Despesa no Financeiro, no valor da nota. `null` se já está lá. */
  expense: NewPurchase | null;
}

/** Um cadastro que já existe ou os dados para achar ou criar um. */
export type InvoiceSupplier =
  | {
      id: string;
      /** CNPJ ou CPF da nota: completa o cadastro que está sem. */
      document: string | null;
    }
  | SupplierData;

export interface NewInvoiceItem {
  code: string | null;
  description: string;
  unit: string | null;
  quantity: Prisma.Decimal;
  /** Quanto entra no estoque a cada unidade da nota. */
  unitsEach: Prisma.Decimal;
  total: Prisma.Decimal;
  /** Um produto que já existe, um para cadastrar ou `null`, que só conta no valor. */
  product: { id: string } | PurchasedProduct | null;
}

const RELATED = {
  items: {
    orderBy: { position: 'asc' },
    include: { product: { select: { id: true, name: true, kind: true, unit: true } } },
  },
  contact: { select: { id: true, name: true } },
  purchaseOrder: { select: { id: true, number: true } },
} satisfies Prisma.PurchaseInvoiceInclude;

type InvoiceWithRelated = Prisma.PurchaseInvoiceGetPayload<{ include: typeof RELATED }>;

/** Quantas a lista mostra, das mais novas para as mais antigas. */
const LIST_LIMIT = 1000;

/** O maior saldo que uma entrada aceita, como nos outros movimentos. */
const MAX_QUANTITY = 1_000_000;

/** Notas recebidas de fornecedores. Uma nota cadastra o que falta, soma no estoque e lança a despesa. */
@Injectable()
export class PurchaseInvoicesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(SalesService) private readonly sales: SalesService,
    @Inject(ProductsService) private readonly products: ProductsService,
    @Inject(ProductSuppliersService) private readonly suppliers: ProductSuppliersService,
    @Inject(PurchaseOrdersService) private readonly orders: PurchaseOrdersService,
    @Inject(StockService) private readonly stock: StockService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Inclui as desfeitas. */
  list(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const invoices = await tx.purchaseInvoice.findMany({
        where: { tenantId, companyId },
        include: RELATED,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: LIST_LIMIT,
      });
      return invoices.map(toView);
    });
  }

  get(tenantId: string, companyId: string, id: string) {
    return this.database.withTenant(tenantId, async (tx) =>
      toView(await requireInvoice(tx, { tenantId, companyId }, id)),
    );
  }

  /** Tudo ou nada. Repetir o pedido com o mesmo `id` devolve a nota já gravada. */
  async create(target: CompanyTarget, data: NewPurchaseInvoice) {
    try {
      return await retryOnDuplicate('PurchaseInvoice', () =>
        this.database.withTenant(target.tenantId, (tx) => this.#create(tx, target, data)),
      );
    } catch (error) {
      // Outro cadastro com o mesmo nome entrou enquanto esta nota era gravada.
      if (!isUniqueViolation(error, 'Contact') && !isUniqueViolation(error, 'Product')) throw error;
      throw new ConflictException(
        'Um fornecedor ou produto com o mesmo nome acabou de ser cadastrado. Atualize a página e confira.',
      );
    }
  }

  async #create(tx: TenantTransaction, target: CompanyTarget, data: NewPurchaseInvoice) {
    const { tenantId, companyId, userId } = target;
    const { id, source, accessKey, number, series, issueDate, total, items, expense } = data;
    await this.companies.requireCompany(tx, tenantId, companyId);
    const existing = await tx.purchaseInvoice.findUnique({
      where: { tenantId_id: { tenantId, id } },
      include: RELATED,
    });
    if (existing) {
      if (isSame(existing, companyId, data)) return toView(existing);
      throw new ConflictException(
        'Esta nota já foi gravada com outros dados. Atualize a página para conferir.',
      );
    }
    const contactId = await this.#supplier(tx, target, data.supplier);
    await requireNew(tx, target, data, contactId);

    const lines = await this.#products(tx, target, items, contactId);
    const arrived = lines.flatMap(({ product, quantity, unitsEach }) =>
      product && product.kind === 'PRODUCT'
        ? [{ productId: product.id, quantity: stockQuantity(product, quantity, unitsEach) }]
        : [],
    );
    const recorded =
      expense &&
      (await this.sales.recordPurchase(tx, target, expense, {
        contactId,
        description: number ? `Nota de compra ${number}` : 'Nota de compra',
      }));
    if (data.purchaseOrderId) {
      await this.orders.deliver(tx, target, data.purchaseOrderId, arrived);
    }
    await tx.purchaseInvoice.create({
      data: {
        ...{ tenantId, id, companyId, source, accessKey, number, series, contactId, total },
        issueDate: toDbDate(issueDate),
        purchaseOrderId: data.purchaseOrderId,
        ...(recorded &&
          ('entryId' in recorded
            ? { expenseEntryId: recorded.entryId }
            : { expenseTitleId: recorded.titleId })),
        createdBy: userId,
      },
    });
    await tx.purchaseInvoiceItem.createMany({
      data: lines.map(({ product, ...line }, index) => ({
        ...line,
        ...{ tenantId, companyId, invoiceId: id, position: index + 1 },
        productId: product?.id ?? null,
      })),
    });
    await this.stock.receive(tx, target, { purchaseInvoiceId: id }, arrived);
    // Duas linhas do mesmo produto: vale o preço da última.
    const purchases = new Map(
      lines.flatMap(({ product, unit, ...line }) =>
        product?.kind === 'PRODUCT'
          ? [[product.id, { ...line, productId: product.id, packageName: unit ?? 'embalagem' }]]
          : [],
      ),
    );
    await this.suppliers.recordPrices(tx, target, contactId, [...purchases.values()]);
    return this.#finish(tx, target, id, 'PURCHASE_INVOICE_IMPORTED');
  }

  /**
   * Tira do estoque o que a nota pôs, desfaz a despesa e reabre o pedido. O que ela cadastrou
   * continua, porque pode já estar em uso. Repetir não muda nada.
   */
  cancel(target: CompanyTarget, id: string) {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM purchase_invoice
        WHERE tenant_id = ${tenantId}::uuid AND id = ${id}::uuid FOR UPDATE`;
      const invoice = await requireInvoice(tx, target, id);
      if (invoice.cancelledAt) return toView(invoice);
      await this.sales.undoPurchase(
        tx,
        target,
        { entryId: invoice.expenseEntryId, titleId: invoice.expenseTitleId },
        'Nota de compra desfeita',
      );
      await this.stock.returnInvoice(tx, target, id);
      if (invoice.purchaseOrderId) await this.orders.reopen(tx, target, invoice.purchaseOrderId);
      await tx.purchaseInvoice.update({
        where: { tenantId_id: { tenantId, id } },
        data: { cancelledAt: new Date() },
      });
      return this.#finish(tx, target, id, 'PURCHASE_INVOICE_CANCELLED');
    });
  }

  async #supplier(tx: TenantTransaction, target: CompanyTarget, supplier: InvoiceSupplier) {
    if (!('id' in supplier)) return this.contacts.findOrCreateSupplier(tx, target, supplier);
    const { id, document } = supplier;
    await this.contacts.requireActive(tx, target.tenantId, target.companyId, id, 'supplier');
    if (document) await this.contacts.completeDocument(tx, target, id, document);
    return id;
  }

  /** Cadastra os que faltam e devolve cada linha com o produto dela. */
  async #products(
    tx: TenantTransaction,
    target: CompanyTarget,
    items: NewInvoiceItem[],
    contactId: string,
  ) {
    const { tenantId, companyId } = target;
    const missing = items.flatMap(({ product }) => (product && 'name' in product ? [product] : []));
    const created = await this.products.createPurchased(tx, target, missing, contactId);
    const ids = items.map(({ product }) => {
      if (!product) return null;
      return 'id' in product ? product.id : created.shift()!;
    });
    const known = [...new Set(ids.filter((id) => id !== null))];
    // O que está sendo comprado não pode virar serviço nem mudar de unidade enquanto isso.
    await tx.$queryRaw`
      SELECT id FROM product
      WHERE tenant_id = ${tenantId}::uuid AND id = ANY(${known}::uuid[]) ORDER BY id FOR UPDATE`;
    const products = new Map(
      (
        await tx.product.findMany({
          where: { tenantId, companyId, id: { in: known } },
          select: { id: true, name: true, kind: true, unit: true, archivedAt: true },
        })
      ).map((product) => [product.id, product]),
    );
    if (products.size < known.length) {
      throw new NotFoundException('Produto ou serviço não encontrado.');
    }
    for (const { name, archivedAt } of products.values()) {
      if (archivedAt) throw new ConflictException(`“${name}” está arquivado. Reative-o antes.`);
    }
    return items.map((item, index) => ({ ...item, product: products.get(ids[index]!) ?? null }));
  }

  async #finish(tx: TenantTransaction, target: CompanyTarget, id: string, action: AuditAction) {
    const { tenantId, userId } = target;
    await this.audit.record(tx, { tenantId, userId, action, subjectId: id });
    return toView(await requireInvoice(tx, target, id));
  }
}

/** Quanto a linha soma no estoque, na unidade do produto e com as três casas do sistema. */
function stockQuantity(
  { name, unit }: { name: string; unit: Parameters<typeof isWhole>[0] },
  quantity: Prisma.Decimal,
  unitsEach: Prisma.Decimal,
): Prisma.Decimal {
  const exact = quantity.times(unitsEach);
  if (isWhole(unit) && !exact.isInteger()) {
    throw new BadRequestException(
      `“${name}” é contado em unidades inteiras. Confira a quantidade e quantas vêm em cada embalagem.`,
    );
  }
  const rounded = exact.toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_EVEN);
  if (rounded.isZero() || rounded.gte(MAX_QUANTITY)) {
    throw new BadRequestException(`Confira a quantidade de “${name}”.`);
  }
  return rounded;
}

/** A mesma nota não entra duas vezes: pela chave ou, sem ela, pelo número e o fornecedor. */
async function requireNew(
  tx: TenantTransaction,
  { tenantId, companyId }: CompanyTarget,
  { accessKey, number, series, total }: NewPurchaseInvoice,
  contactId: string,
) {
  const same: Prisma.PurchaseInvoiceWhereInput[] = [];
  if (accessKey) same.push({ accessKey });
  // Uma das duas sem a chave: a foto pode não ter mostrado o que o XML traz.
  if (number) {
    same.push({
      ...{ contactId, number, total },
      ...(series && { OR: [{ series }, { series: null }] }),
      ...(accessKey && { accessKey: null }),
    });
  }
  if (same.length === 0) return;
  const repeated = await tx.purchaseInvoice.findFirst({
    where: { tenantId, companyId, cancelledAt: null, OR: same },
    select: { createdAt: true },
  });
  if (!repeated) return;
  throw new ConflictException(
    'Esta nota já foi importada. Para importar de novo, desfaça a primeira em Notas de compra.',
  );
}

async function requireInvoice(
  tx: TenantTransaction,
  { tenantId, companyId }: Omit<CompanyTarget, 'userId'>,
  id: string,
) {
  const invoice = await tx.purchaseInvoice.findFirst({
    where: { tenantId, companyId, id },
    include: RELATED,
  });
  if (!invoice) throw new NotFoundException('Nota de compra não encontrada.');
  return invoice;
}

const isSame = (
  invoice: InvoiceWithRelated,
  companyId: string,
  { accessKey, number, issueDate, total, items, expense }: NewPurchaseInvoice,
) =>
  invoice.companyId === companyId &&
  invoice.accessKey === accessKey &&
  invoice.number === number &&
  fromDbDate(invoice.issueDate) === issueDate &&
  invoice.total.equals(total) &&
  (invoice.expenseEntryId ?? invoice.expenseTitleId) === (expense?.id.toLowerCase() ?? null) &&
  invoice.items.length === items.length &&
  invoice.items.every(({ description, quantity, unitsEach, total }, index) => {
    const item = items[index]!;
    return (
      description === item.description &&
      quantity.equals(item.quantity) &&
      unitsEach.equals(item.unitsEach) &&
      total.equals(item.total)
    );
  });

const toView = (invoice: InvoiceWithRelated) => ({
  id: invoice.id,
  source: invoice.source,
  accessKey: invoice.accessKey,
  number: invoice.number,
  series: invoice.series,
  issueDate: fromDbDate(invoice.issueDate),
  total: moneyToJson(invoice.total),
  supplier: invoice.contact,
  purchaseOrder: invoice.purchaseOrder,
  items: invoice.items.map(({ code, description, unit, quantity, unitsEach, total, product }) => ({
    code,
    description,
    unit,
    quantity: quantity.toFixed(),
    unitsEach: unitsEach.toFixed(),
    total: moneyToJson(total),
    product,
  })),
  expense:
    invoice.expenseEntryId || invoice.expenseTitleId
      ? { entryId: invoice.expenseEntryId, titleId: invoice.expenseTitleId }
      : null,
  createdAt: invoice.createdAt.toISOString(),
  cancelled: invoice.cancelledAt !== null,
});
