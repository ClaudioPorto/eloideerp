import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import type { AuditAction } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import {
  type CompanyTarget,
  ContactsService,
  type NewPurchase,
  SalesService,
} from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { addSupplier, termsToJson } from '../products/products.service.ts';
import type { Demand } from '../products/stock-plan.ts';
import { StockService } from '../products/stock.service.ts';

export type PurchaseOrderStatus = 'OPEN' | 'RECEIVED' | 'CANCELLED';

export interface NewPurchaseOrder {
  id: string;
  /** Fornecedor. `null` se a compra não é com alguém cadastrado. */
  contactId: string | null;
  notes: string | null;
  /** Quanto o fornecedor cobra para entregar. */
  freight: Prisma.Decimal | null;
  items: OrderItem[];
}

export interface OrderItem extends Demand {
  /** Como o fornecedor vende: caixa com 12. `quantity` continua na unidade do estoque. */
  package: { name: string; quantity: Prisma.Decimal } | null;
  /** De cada embalagem ou, sem ela, de cada unidade do estoque. */
  price: Prisma.Decimal | null;
}

export interface Receipt {
  /** Quanto chegou de cada item do pedido, zero se não veio. */
  items: Demand[];
  /** Despesa no Financeiro. `null` se a pessoa não quer registrar agora. */
  expense: NewPurchase | null;
}

const RELATED = {
  items: {
    orderBy: { position: 'asc' },
    include: { product: { select: { name: true, unit: true } } },
  },
  contact: { select: { id: true, name: true } },
  invoices: { where: { cancelledAt: null }, select: { id: true, number: true } },
} satisfies Prisma.PurchaseOrderInclude;

type OrderWithRelated = Prisma.PurchaseOrderGetPayload<{ include: typeof RELATED }>;

/** Quantos a lista mostra, dos mais novos para os mais antigos. */
const LIST_LIMIT = 1000;

/** Pedidos de compra. Nada é enviado ao fornecedor: quem manda é a pessoa. */
@Injectable()
export class PurchaseOrdersService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(SalesService) private readonly sales: SalesService,
    @Inject(StockService) private readonly stock: StockService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  list(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const orders = await tx.purchaseOrder.findMany({
        where: { tenantId, companyId },
        include: RELATED,
        orderBy: { number: 'desc' },
        take: LIST_LIMIT,
      });
      return orders.map(toView);
    });
  }

  get(tenantId: string, companyId: string, id: string) {
    return this.database.withTenant(tenantId, async (tx) =>
      toView(await requireOrder(tx, { tenantId, companyId }, id)),
    );
  }

  /**
   * Repetir o pedido com o mesmo `id` e os mesmos dados devolve o já gravado. O fornecedor vira o
   * principal dos produtos que ainda não têm um.
   */
  create(target: CompanyTarget, { id, contactId, notes, freight, items }: NewPurchaseOrder) {
    const { tenantId, companyId, userId } = target;
    return retryOnDuplicate('PurchaseOrder', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await this.companies.requireCompany(tx, tenantId, companyId);
        const existing = await tx.purchaseOrder.findUnique({
          where: { tenantId_id: { tenantId, id } },
          include: RELATED,
        });
        if (existing) {
          const same =
            existing.companyId === companyId &&
            existing.contactId === contactId &&
            existing.notes === notes &&
            isSame(existing.freight, freight) &&
            existing.items.length === items.length &&
            existing.items.every((item, index) => {
              const { productId, quantity, package: pack, price } = items[index]!;
              return (
                item.productId === productId &&
                item.quantity.equals(quantity) &&
                item.packageName === (pack?.name ?? null) &&
                isSame(item.packageQuantity, pack?.quantity ?? null) &&
                isSame(item.price, price)
              );
            });
          if (same) return toView(existing);
          throw new ConflictException(
            'Este pedido já foi gravado com outros dados. Atualize a página para conferir.',
          );
        }
        if (contactId) {
          await this.contacts.requireActive(tx, tenantId, companyId, contactId, 'supplier');
        }
        await requireBuyable(tx, target, items);
        await tx.purchaseOrder.create({
          data: {
            tenantId,
            id,
            companyId,
            contactId,
            notes,
            freight,
            number: await nextNumber(tx, target),
            createdBy: userId,
          },
        });
        await tx.purchaseOrderItem.createMany({
          data: items.map(({ package: pack, ...item }, index) => ({
            ...item,
            packageName: pack?.name ?? null,
            packageQuantity: pack?.quantity ?? null,
            tenantId,
            companyId,
            orderId: id,
            position: index + 1,
          })),
        });
        if (contactId) {
          const productIds = items.map(({ productId }) => productId);
          await addSupplier(tx, { tenantId, companyId }, productIds, contactId);
          await tx.product.updateMany({
            where: { tenantId, companyId, id: { in: productIds }, supplierId: null },
            data: { supplierId: contactId },
          });
        }
        return this.#finish(tx, target, id, 'PURCHASE_ORDER_CREATED');
      }),
    );
  }

  /** A compra chegou: soma no estoque e, se vier `expense`, registra a despesa, tudo junto. */
  receive(target: CompanyTarget, id: string, { items, expense }: Receipt) {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      const order = await lockOrder(tx, target, id);
      const arrived = new Map(items.map(({ productId, quantity }) => [productId, quantity]));
      if (
        arrived.size !== order.items.length ||
        order.items.some(({ productId }) => !arrived.has(productId))
      ) {
        throw new BadRequestException('Informe quanto chegou de cada item do pedido.');
      }
      if (order.receivedAt) {
        const same =
          (order.expenseEntryId ?? order.expenseTitleId) === (expense?.id.toLowerCase() ?? null) &&
          order.items.every((item) => item.receivedQuantity?.equals(arrived.get(item.productId)!));
        if (same) return toView(order);
        throw new ConflictException('Este pedido já foi recebido.');
      }
      if (order.cancelledAt) throw new ConflictException('Este pedido foi cancelado.');
      if (items.every(({ quantity }) => quantity.isZero())) {
        throw new BadRequestException('Se nada chegou, cancele o pedido.');
      }
      const recorded =
        expense &&
        (await this.sales.recordPurchase(tx, target, expense, {
          contactId: order.contactId,
          description: `Pedido de compra ${order.number}`,
        }));
      await tx.purchaseOrder.update({
        where: { tenantId_id: { tenantId, id } },
        data: {
          receivedAt: new Date(),
          ...(recorded &&
            ('entryId' in recorded
              ? { expenseEntryId: recorded.entryId }
              : { expenseTitleId: recorded.titleId })),
        },
      });
      for (const [productId, receivedQuantity] of arrived) {
        await tx.purchaseOrderItem.update({
          where: { tenantId_orderId_productId: { tenantId, orderId: id, productId } },
          data: { receivedQuantity },
        });
      }
      await this.stock.receive(tx, target, { purchaseOrderId: id }, items);
      return this.#finish(tx, target, id, 'PURCHASE_ORDER_RECEIVED');
    });
  }

  /**
   * Fecha o pedido que uma nota entregou, na transação dela. Quem mexe no estoque e registra a
   * despesa é a nota.
   */
  async deliver(tx: TenantTransaction, target: CompanyTarget, id: string, items: Demand[]) {
    const { tenantId, userId } = target;
    const order = await lockOrder(tx, target, id);
    if (order.receivedAt) throw new ConflictException('Este pedido já foi recebido.');
    if (order.cancelledAt) throw new ConflictException('Este pedido foi cancelado.');
    await tx.purchaseOrder.update({
      where: { tenantId_id: { tenantId, id } },
      data: { receivedAt: new Date() },
    });
    for (const { productId } of order.items) {
      const receivedQuantity = items
        .filter((item) => item.productId === productId)
        .reduce((sum, { quantity }) => sum.plus(quantity), new Prisma.Decimal(0));
      await tx.purchaseOrderItem.update({
        where: { tenantId_orderId_productId: { tenantId, orderId: id, productId } },
        data: { receivedQuantity },
      });
    }
    const action = 'PURCHASE_ORDER_RECEIVED';
    await this.audit.record(tx, { tenantId, userId, action, subjectId: id });
  }

  /** O pedido volta a esperar, porque a nota que o entregou foi desfeita. */
  async reopen(tx: TenantTransaction, target: CompanyTarget, id: string) {
    const { tenantId } = target;
    await lockOrder(tx, target, id);
    await tx.purchaseOrder.update({
      where: { tenantId_id: { tenantId, id } },
      data: { receivedAt: null },
    });
    await tx.purchaseOrderItem.updateMany({
      where: { tenantId, orderId: id },
      data: { receivedQuantity: null },
    });
  }

  /** Repetir não muda nada. */
  cancel(target: CompanyTarget, id: string) {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      const order = await lockOrder(tx, target, id);
      if (order.receivedAt) throw new ConflictException('Este pedido já foi recebido.');
      if (order.cancelledAt) return toView(order);
      await tx.purchaseOrder.update({
        where: { tenantId_id: { tenantId, id } },
        data: { cancelledAt: new Date() },
      });
      return this.#finish(tx, target, id, 'PURCHASE_ORDER_CANCELLED');
    });
  }

  async #finish(tx: TenantTransaction, target: CompanyTarget, id: string, action: AuditAction) {
    const { tenantId, userId } = target;
    await this.audit.record(tx, { tenantId, userId, action, subjectId: id });
    return toView(await requireOrder(tx, target, id));
  }
}

const isSame = (a: Prisma.Decimal | null, b: Prisma.Decimal | null) =>
  a && b ? a.equals(b) : a === b;

async function requireOrder(
  tx: TenantTransaction,
  { tenantId, companyId }: Omit<CompanyTarget, 'userId'>,
  id: string,
) {
  const order = await tx.purchaseOrder.findFirst({
    where: { tenantId, companyId, id },
    include: RELATED,
  });
  if (!order) throw new NotFoundException('Pedido de compra não encontrado.');
  return order;
}

/** Receber e cancelar ao mesmo tempo esperam um pelo outro. */
async function lockOrder(tx: TenantTransaction, target: CompanyTarget, id: string) {
  await tx.$queryRaw`
    SELECT id FROM purchase_order
    WHERE tenant_id = ${target.tenantId}::uuid AND id = ${id}::uuid FOR UPDATE`;
  return requireOrder(tx, target, id);
}

async function requireBuyable(
  tx: TenantTransaction,
  { tenantId, companyId }: CompanyTarget,
  items: Demand[],
) {
  const ids = items.map(({ productId }) => productId);
  // O que está sendo pedido não pode virar serviço enquanto isso.
  await tx.$queryRaw`
    SELECT id FROM product
    WHERE tenant_id = ${tenantId}::uuid AND id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
  const products = await tx.product.findMany({ where: { tenantId, companyId, id: { in: ids } } });
  if (products.length < ids.length) throw new NotFoundException('Produto não encontrado.');
  for (const { name, kind, archivedAt } of products) {
    if (kind === 'SERVICE') {
      throw new ConflictException(`“${name}” é um serviço e não entra em um pedido de compra.`);
    }
    if (archivedAt) throw new ConflictException(`“${name}” está arquivado. Reative-o antes.`);
  }
}

/** Dois pedidos criados juntos esperam um pelo outro, e não ficam com o mesmo número. */
async function nextNumber(tx: TenantTransaction, { tenantId, companyId }: CompanyTarget) {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${`purchase_order_number:${tenantId}:${companyId.toLowerCase()}`}, 0))`;
  const { _max } = await tx.purchaseOrder.aggregate({
    where: { tenantId, companyId },
    _max: { number: true },
  });
  return (_max.number ?? 0) + 1;
}

function toView(order: OrderWithRelated) {
  const status: PurchaseOrderStatus = order.receivedAt
    ? 'RECEIVED'
    : order.cancelledAt
      ? 'CANCELLED'
      : 'OPEN';
  return {
    id: order.id,
    number: order.number,
    status,
    supplier: order.contact,
    notes: order.notes,
    freight: order.freight && moneyToJson(order.freight),
    items: order.items.map(({ productId, product, quantity, receivedQuantity, ...terms }) => ({
      productId,
      ...product,
      quantity: quantity.toFixed(),
      ...termsToJson(terms),
      receivedQuantity: receivedQuantity?.toFixed() ?? null,
    })),
    expense:
      order.expenseEntryId || order.expenseTitleId
        ? { entryId: order.expenseEntryId, titleId: order.expenseTitleId }
        : null,
    invoice: order.invoices[0] ?? null,
    createdAt: order.createdAt.toISOString(),
    receivedAt: order.receivedAt?.toISOString() ?? null,
  };
}
