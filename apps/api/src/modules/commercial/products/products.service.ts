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
import { costingToJson, costsOf } from './costs.ts';
import { forecastOf, usageOf } from './forecast.ts';
import { isMass, isWhole } from './units.ts';

export interface Content {
  quantity: Prisma.Decimal;
  unit: ProductUnit;
}

export interface NewProduct {
  kind: ProductKind;
  /** Se a empresa vende. Pode ser vendido e também ser insumo de outro. */
  forSale: boolean;
  name: string;
  price: Prisma.Decimal | null;
  /** Quanto custa para a empresa. `null` usa o preço do fornecedor principal. */
  cost: Prisma.Decimal | null;
  /** Se o saldo interessa. A gasolina pode ter só custo. */
  tracksStock: boolean;
  unit: ProductUnit;
  /** Quanto há em cada unidade, como 0,3 litro. */
  content: Content | null;
  /** Quantos quilos tem um litro. `null` vale 1. */
  literWeight: Prisma.Decimal | null;
  minStock: Prisma.Decimal | null;
  /** Fornecedor principal. */
  supplierId: string | null;
}

/** O que se sabe de um produto ou serviço que chegou em uma nota. */
export type PurchasedProduct = Pick<NewProduct, 'kind' | 'forSale' | 'name' | 'unit'>;

/** Sem `id`, quem o cria é a API. */
export type ProductCreation = NewProduct & { id?: string | undefined };

export type ProductChange = { [Field in keyof NewProduct]?: NewProduct[Field] | undefined } & {
  archived?: boolean | undefined;
};

const RELATED = {
  recipe: { orderBy: { position: 'asc' } },
  supplier: { select: { id: true, name: true } },
  suppliers: {
    orderBy: [{ contact: { name: 'asc' } }, { contactId: 'asc' }],
    include: { contact: { select: { name: true } } },
  },
} satisfies Prisma.ProductInclude;

type ProductWithRelated = Prisma.ProductGetPayload<{ include: typeof RELATED }>;

/** Produtos e serviços que a empresa vende ou usa. */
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

  /** Se há produtos, serviços ou os dois entre os informados, também os arquivados. */
  async kindsOf(tx: TenantTransaction, tenantId: string, companyId: string, ids: string[]) {
    const wanted = [...new Set(ids)];
    const products = await tx.product.findMany({
      where: { tenantId, companyId, id: { in: wanted } },
      select: { kind: true },
    });
    if (products.length < wanted.length) {
      throw new NotFoundException('Produto ou serviço não encontrado.');
    }
    return new Set(products.map(({ kind }) => kind));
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
    { id = randomUUID(), content, ...data }: ProductCreation,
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
            await this.contacts.requireActive(tx, tenantId, companyId, data.supplierId, 'supplier');
          }
          await tx.product.create({
            data: {
              ...data,
              ...contentColumns(content),
              tenantId,
              id,
              companyId,
            },
          });
          if (data.supplierId) {
            await addSupplier(tx, { tenantId, companyId }, [id], data.supplierId);
          }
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

  /**
   * Cadastra o que veio em uma nota, com o fornecedor dela como principal, e devolve o `id` de cada
   * um, na ordem. O mesmo nome em duas linhas é o mesmo cadastro.
   */
  async createPurchased(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    products: PurchasedProduct[],
    contactId: string,
  ): Promise<string[]> {
    const created = new Map<string, PurchasedProduct & { id: string }>();
    const ids = products.map((product) => {
      const key = product.name.toLowerCase();
      const same = created.get(key);
      if (same && (same.kind !== product.kind || same.unit !== product.unit)) {
        throw new ConflictException(
          `“${product.name}” está em duas linhas com tipo ou unidade diferente. Use nomes diferentes.`,
        );
      }
      const { id } = same ?? { id: randomUUID() };
      if (!same) created.set(key, { ...product, id });
      return id;
    });
    if (created.size === 0) return ids;
    const [repeated] = await tx.$queryRaw<{ name: string }[]>`
      SELECT name FROM product
      WHERE tenant_id = ${tenantId}::uuid AND company_id = ${companyId}::uuid
        AND archived_at IS NULL
        AND lower(name) IN (SELECT lower(n) FROM unnest(${[...created.values()].map(({ name }) => name)}::text[]) n)
      LIMIT 1`;
    if (repeated) {
      throw new ConflictException(
        `Já existe “${repeated.name}” no cadastro. Escolha-o na lista ou use outro nome.`,
      );
    }
    await tx.product.createMany({
      data: [...created.values()].map((product) => ({
        ...product,
        tenantId,
        companyId,
        supplierId: product.kind === 'SERVICE' ? null : contactId,
      })),
    });
    for (const { id } of created.values()) {
      await this.audit.record(tx, { tenantId, userId, action: 'PRODUCT_CREATED', subjectId: id });
    }
    return ids;
  }

  /** Pedido repetido não muda nada. */
  change(
    { tenantId, companyId, userId }: CompanyTarget,
    id: string,
    { content, ...change }: ProductChange,
  ) {
    return refusingRepeated(
      this.database.withTenant(tenantId, async (tx) => {
        const current = await lockProduct(tx, tenantId, companyId, id);
        const unit = change.unit ?? current.unit;
        const { data, events } = registryUpdate(current, {
          ...change,
          // Só o que se conta inteiro tem conteúdo, e só o que se pesa, o peso do litro.
          ...contentColumns(isWhole(unit) ? content : null),
          literWeight: isMass(unit) ? change.literWeight : null,
        });
        if (events.length === 0) return readProduct(tx, tenantId, companyId, id);
        if ('supplierId' in data && change.supplierId) {
          await this.contacts.requireActive(tx, tenantId, companyId, change.supplierId, 'supplier');
        }
        const isNowService = change.kind === 'SERVICE' && current.kind !== 'SERVICE';
        if (isNowService && (await hasStock(tx, current))) {
          throw new ConflictException(
            'Um serviço não tem estoque nem fornecedor, e este cadastro já tem. Cadastre o serviço à parte.',
          );
        }
        if ('unit' in data && (await isInUse(tx, current))) {
          throw new ConflictException(
            'A unidade não muda depois que o produto tem estoque, receita ou embalagem de fornecedor. Cadastre outro com a unidade certa.',
          );
        }
        await tx.product.update({
          where: { tenantId_id: { tenantId, id } },
          data,
        });
        if ('supplierId' in data && change.supplierId) {
          await addSupplier(tx, { tenantId, companyId }, [id], change.supplierId);
        }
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

const contentColumns = (content: Content | null | undefined) =>
  content === undefined
    ? {}
    : { contentQuantity: content?.quantity ?? null, contentUnit: content?.unit ?? null };

/** Põe o fornecedor na lista de cada produto, sem mexer em quem já estava. */
export const addSupplier = (
  tx: TenantTransaction,
  scope: { tenantId: string; companyId: string },
  productIds: string[],
  contactId: string,
) =>
  tx.productSupplier.createMany({
    data: productIds.map((productId) => ({ ...scope, productId, contactId })),
    skipDuplicates: true,
  });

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

/** Se o produto já teve movimento ou tem embalagem de fornecedor. */
async function hasStock(tx: TenantTransaction, { tenantId, id, suppliers }: ProductWithRelated) {
  if (suppliers.some(({ packageQuantity }) => packageQuantity)) return true;
  const moved = await tx.stockMovement.findFirst({
    where: { tenantId, productId: id },
    select: { id: true },
  });
  return moved !== null;
}

/** Se as quantidades já gravadas dependem da unidade do produto. */
async function isInUse(tx: TenantTransaction, product: ProductWithRelated) {
  const { tenantId, id, recipeYield } = product;
  if (recipeYield || (await hasStock(tx, product))) return true;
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

/** Saldo de cada produto. Fica de fora quem nunca teve movimento ou não é controlado. */
export async function stockOf(tx: TenantTransaction, tenantId: string, ids: string[]) {
  const sums = await tx.stockMovement.groupBy({
    by: ['productId'],
    where: { tenantId, productId: { in: ids }, product: { tracksStock: true } },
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

/** A embalagem e o preço dela, no cadastro e no pedido de compra. */
export const termsToJson = (terms: {
  packageName: string | null;
  packageQuantity: Prisma.Decimal | null;
  price: Prisma.Decimal | null;
}) => ({
  package:
    terms.packageName && terms.packageQuantity
      ? { name: terms.packageName, quantity: terms.packageQuantity.toFixed() }
      : null,
  price: terms.price && moneyToJson(terms.price),
});

async function toViews(tx: TenantTransaction, tenantId: string, products: ProductWithRelated[]) {
  const ids = products.map(({ id }) => id);
  const stock = await stockOf(tx, tenantId, ids);
  const onOrder = await onOrderOf(tx, tenantId, ids);
  const usage = await usageOf(tx, tenantId, ids);
  const [first] = products;
  if (!first) return [];
  const costs = await costsOf(tx, tenantId, first.companyId);
  const forecast = (product: ProductWithRelated) => {
    const used = usage.get(product.id);
    if (!used || !product.tracksStock || product.kind === 'SERVICE') return null;
    const main = product.suppliers.find(({ contactId }) => contactId === product.supplierId);
    return forecastOf(used, {
      whole: isWhole(product.unit),
      made: product.recipeYield !== null,
      deliveryDays: main?.deliveryDays ?? null,
    });
  };
  return products.map((product) => ({
    id: product.id,
    kind: product.kind,
    forSale: product.forSale,
    name: product.name,
    price: product.price && moneyToJson(product.price),
    cost: product.cost && moneyToJson(product.cost),
    costing: costingToJson(costs.get(product.id)!),
    tracksStock: product.tracksStock,
    unit: product.unit,
    content: product.contentQuantity &&
      product.contentUnit && {
        quantity: product.contentQuantity.toFixed(),
        unit: product.contentUnit,
      },
    recipe: product.recipeYield && {
      yield: product.recipeYield.toFixed(),
      items: product.recipe.map(({ componentId, quantity }) => ({
        productId: componentId,
        quantity: quantity.toFixed(),
      })),
    },
    literWeight: product.literWeight?.toFixed() ?? null,
    minStock: product.minStock?.toFixed() ?? null,
    stock: stock.get(product.id)?.toFixed() ?? null,
    onOrder: onOrder.get(product.id)?.toFixed() ?? '0',
    forecast: forecast(product),
    supplier: product.supplier,
    suppliers: product.suppliers.map((supplier) => ({
      id: supplier.contactId,
      name: supplier.contact.name,
      ...termsToJson(supplier),
      minQuantity: supplier.minQuantity?.toFixed() ?? null,
      deliveryDays: supplier.deliveryDays,
    })),
    createdAt: product.createdAt.toISOString(),
    archived: product.archivedAt !== null,
  }));
}
