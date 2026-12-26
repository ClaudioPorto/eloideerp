import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import type { ProductKind, ProductUnit } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { isUniqueViolation, retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { type CompanyTarget, ContactsService, registryUpdate } from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';

export interface NewProduct {
  kind: ProductKind;
  name: string;
  price: Prisma.Decimal | null;
  unit: ProductUnit;
  minStock: Prisma.Decimal | null;
  /** Fornecedor principal. */
  supplierId: string | null;
}

/** Sem `id`, quem o cria é a API. */
export type ProductCreation = NewProduct & { id?: string | undefined };

export type ProductChange = { [Field in keyof NewProduct]?: NewProduct[Field] | undefined } & {
  archived?: boolean | undefined;
};

const RELATED = {
  recipe: { orderBy: { position: 'asc' } },
  supplier: { select: { id: true, name: true } },
} satisfies Prisma.ProductInclude;

type ProductWithRelated = Prisma.ProductGetPayload<{ include: typeof RELATED }>;

/** Produtos e serviços que a empresa vende e ingredientes que ela usa. */
@Injectable()
export class ProductsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Inclui os arquivados. */
  list(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const products = await tx.product.findMany({
        where: { tenantId, companyId },
        include: RELATED,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return toViews(tx, tenantId, products);
    });
  }

  get(tenantId: string, companyId: string, id: string) {
    return this.database.withTenant(tenantId, (tx) => readProduct(tx, tenantId, companyId, id));
  }

  /**
   * Repetir o pedido com o mesmo `id` devolve o cadastro já gravado, mesmo com outros dados: ele
   * pode ter sido editado entre um envio e outro.
   */
  create(
    { tenantId, companyId, userId }: CompanyTarget,
    { id = randomUUID(), ...data }: ProductCreation,
  ) {
    return refusingRepeated(
      retryOnDuplicate('Product', () =>
        this.database.withTenant(tenantId, async (tx) => {
          await this.companies.requireCompany(tx, tenantId, companyId);
          const existing = await tx.product.findUnique({
            where: { tenantId_id: { tenantId, id } },
          });
          if (existing?.companyId === companyId) return readProduct(tx, tenantId, companyId, id);
          if (existing) throw new ConflictException('Este identificador já foi usado.');
          if (data.supplierId) {
            await this.contacts.requireActive(tx, tenantId, companyId, data.supplierId);
          }
          await tx.product.create({ data: { ...data, tenantId, id, companyId } });
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: 'PRODUCT_CREATED',
            subjectId: id,
          });
          return readProduct(tx, tenantId, companyId, id);
        }),
      ),
    );
  }

  /** Pedido repetido não muda nada. */
  change({ tenantId, companyId, userId }: CompanyTarget, id: string, change: ProductChange) {
    return refusingRepeated(
      this.database.withTenant(tenantId, async (tx) => {
        const current = await lockProduct(tx, tenantId, companyId, id);
        const { data, events } = registryUpdate(current, {
          ...change,
          price: ifChanged(current.price, change.price),
          minStock: ifChanged(current.minStock, change.minStock),
        });
        if (events.length === 0) return readProduct(tx, tenantId, companyId, id);
        if ('supplierId' in data && change.supplierId) {
          await this.contacts.requireActive(tx, tenantId, companyId, change.supplierId);
        }
        const isNowService = change.kind === 'SERVICE' && current.kind !== 'SERVICE';
        if (('unit' in data || isNowService) && (await isInUse(tx, current))) {
          throw new ConflictException(
            isNowService
              ? 'Um serviço não tem estoque nem receita, e este cadastro já tem. Cadastre o serviço à parte.'
              : 'A unidade não muda depois que o produto tem estoque ou entra em uma receita. Cadastre outro com a unidade certa.',
          );
        }
        await tx.product.update({
          where: { tenantId_id: { tenantId, id } },
          data,
        });
        for (const event of events) {
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: `PRODUCT_${event}`,
            subjectId: id,
          });
        }
        return readProduct(tx, tenantId, companyId, id);
      }),
    );
  }
}

/** `undefined` se o número é o mesmo, para não contar como mudança. */
const ifChanged = (
  current: Prisma.Decimal | null,
  next: Prisma.Decimal | null | undefined,
): Prisma.Decimal | null | undefined => (next && current?.equals(next) ? undefined : next);

/** Lê o cadastro com a receita e o estoque. */
export async function readProduct(
  tx: TenantTransaction,
  tenantId: string,
  companyId: string,
  id: string,
) {
  const [view] = await toViews(tx, tenantId, [
    await requireProduct(tx, { tenantId, companyId, id }),
  ]);
  return view!;
}

async function requireProduct(
  tx: TenantTransaction,
  where: { tenantId: string; companyId: string; id: string },
): Promise<ProductWithRelated> {
  const product = await tx.product.findFirst({ where, include: RELATED });
  if (!product) throw new NotFoundException('Produto ou serviço não encontrado.');
  return product;
}

/**
 * Receitas e movimentos da empresa vão um de cada vez: um movimento mexe em vários produtos, e duas
 * receitas gravadas juntas poderiam formar um ciclo que nenhuma das duas vê.
 */
export const lockStock = (tx: TenantTransaction, tenantId: string, companyId: string) =>
  tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${`stock:${tenantId}:${companyId.toLowerCase()}`}, 0))`;

/** Duas mudanças do mesmo produto, ou do estoque dele, esperam uma pela outra. */
export async function lockProduct(
  tx: TenantTransaction,
  tenantId: string,
  companyId: string,
  id: string,
) {
  await tx.$queryRaw`
    SELECT id FROM product
    WHERE tenant_id = ${tenantId}::uuid AND id = ${id}::uuid FOR UPDATE`;
  return requireProduct(tx, { tenantId, companyId, id });
}

/** Se as quantidades já gravadas dependem da unidade do produto. */
async function isInUse(tx: TenantTransaction, { tenantId, id, recipeYield }: ProductWithRelated) {
  if (recipeYield) return true;
  const moved = await tx.stockMovement.findFirst({
    where: { tenantId, productId: id },
    select: { id: true },
  });
  if (moved) return true;
  const used = await tx.recipeItem.findFirst({
    where: { tenantId, componentId: id },
    select: { productId: true },
  });
  return used !== null;
}

async function refusingRepeated<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (!isUniqueViolation(error, 'Product')) throw error;
    throw new ConflictException('Já existe um cadastro ativo com este nome.');
  }
}

/** Saldo de cada produto. Fica de fora quem nunca teve movimento. */
export async function stockOf(tx: TenantTransaction, tenantId: string, ids: string[]) {
  const sums = await tx.stockMovement.groupBy({
    by: ['productId'],
    where: { tenantId, productId: { in: ids } },
    _sum: { quantity: true },
  });
  return new Map(sums.map(({ productId, _sum }) => [productId, _sum.quantity!]));
}

/** Quanto já foi pedido a fornecedores e ainda não chegou. */
async function onOrderOf(tx: TenantTransaction, tenantId: string, ids: string[]) {
  const sums = await tx.purchaseOrderItem.groupBy({
    by: ['productId'],
    where: { tenantId, productId: { in: ids }, order: { receivedAt: null, cancelledAt: null } },
    _sum: { quantity: true },
  });
  return new Map(sums.map(({ productId, _sum }) => [productId, _sum.quantity!]));
}

async function toViews(tx: TenantTransaction, tenantId: string, products: ProductWithRelated[]) {
  const ids = products.map(({ id }) => id);
  const stock = await stockOf(tx, tenantId, ids);
  const onOrder = await onOrderOf(tx, tenantId, ids);
  return products.map((product) => ({
    id: product.id,
    kind: product.kind,
    name: product.name,
    price: product.price && moneyToJson(product.price),
    unit: product.unit,
    recipe: product.recipeYield && {
      yield: product.recipeYield.toFixed(),
      items: product.recipe.map(({ componentId, quantity }) => ({
        productId: componentId,
        quantity: quantity.toFixed(),
      })),
    },
    minStock: product.minStock?.toFixed() ?? null,
    stock: stock.get(product.id)?.toFixed() ?? null,
    onOrder: onOrder.get(product.id)?.toFixed() ?? '0',
    supplier: product.supplier,
    archived: product.archivedAt !== null,
  }));
}
