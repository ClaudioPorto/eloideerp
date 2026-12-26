import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import type { CompanyTarget } from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { lockProduct, lockStock, readProduct } from './products.service.ts';
import { findCycle } from './recipe-cycle.ts';

export interface Recipe {
  /** Quanto a receita faz, na unidade do produto. */
  yield: Prisma.Decimal;
  items: { productId: string; quantity: Prisma.Decimal }[];
}

/** Ficha técnica: o que um produto leva. Um item pode ter a própria receita. */
@Injectable()
export class RecipesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Troca a receita inteira. Repetir o pedido não muda nada. */
  save(target: CompanyTarget, id: string, recipe: Recipe) {
    const { tenantId, companyId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await lockStock(tx, tenantId, companyId);
      const product = await lockProduct(tx, tenantId, companyId, id);
      if (product.kind === 'SERVICE') {
        throw new ConflictException('Um serviço não tem ficha técnica.');
      }
      const same =
        product.recipeYield?.equals(recipe.yield) &&
        product.recipe.length === recipe.items.length &&
        product.recipe.every((item, index) => {
          const { productId, quantity } = recipe.items[index]!;
          return item.componentId === productId.toLowerCase() && item.quantity.equals(quantity);
        });
      if (same) return readProduct(tx, tenantId, companyId, id);
      await this.#requireComponents(tx, target, product, recipe);
      await tx.recipeItem.deleteMany({ where: { tenantId, productId: id } });
      await tx.recipeItem.createMany({
        data: recipe.items.map(({ productId, quantity }, index) => ({
          tenantId,
          companyId,
          productId: id,
          componentId: productId,
          quantity,
          position: index + 1,
        })),
      });
      return this.#finish(tx, target, id, recipe.yield);
    });
  }

  /** O produto continua cadastrado. Repetir não muda nada. */
  remove(target: CompanyTarget, id: string) {
    const { tenantId, companyId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await lockStock(tx, tenantId, companyId);
      const { recipeYield } = await lockProduct(tx, tenantId, companyId, id);
      if (!recipeYield) return readProduct(tx, tenantId, companyId, id);
      await tx.recipeItem.deleteMany({ where: { tenantId, productId: id } });
      return this.#finish(tx, target, id, null);
    });
  }

  async #finish(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    id: string,
    recipeYield: Prisma.Decimal | null,
  ) {
    await tx.product.update({ where: { tenantId_id: { tenantId, id } }, data: { recipeYield } });
    await this.audit.record(tx, {
      tenantId,
      userId,
      action: recipeYield ? 'PRODUCT_RECIPE_CHANGED' : 'PRODUCT_RECIPE_REMOVED',
      subjectId: id,
    });
    return readProduct(tx, tenantId, companyId, id);
  }

  async #requireComponents(
    tx: TenantTransaction,
    { tenantId, companyId }: CompanyTarget,
    product: { id: string; recipe: { componentId: string }[] },
    { items }: Recipe,
  ) {
    const ids = items.map(({ productId }) => productId.toLowerCase());
    // O que está sendo usado não pode virar serviço nem mudar de unidade enquanto isso.
    await tx.$queryRaw`
      SELECT id FROM product
      WHERE tenant_id = ${tenantId}::uuid AND id = ANY(${ids}::uuid[]) ORDER BY id FOR SHARE`;
    const components = await tx.product.findMany({
      where: { tenantId, companyId, id: { in: ids } },
    });
    if (components.length < ids.length) {
      throw new NotFoundException('Produto ou serviço não encontrado.');
    }
    const kept = new Set(product.recipe.map(({ componentId }) => componentId));
    for (const { id, name, kind, archivedAt } of components) {
      if (kind === 'SERVICE') {
        throw new ConflictException(`“${name}” é um serviço e não entra em uma receita.`);
      }
      if (archivedAt && !kept.has(id)) {
        throw new ConflictException(`“${name}” está arquivado. Reative-o antes.`);
      }
    }
    const all = await tx.recipeItem.findMany({
      where: { tenantId, companyId, productId: { not: product.id } },
      select: { productId: true, componentId: true },
    });
    const cycle = findCycle(product.id, ids, all);
    if (cycle) {
      const name = components.find(({ id }) => id === cycle)!.name;
      throw new BadRequestException(
        cycle === product.id
          ? 'Um produto não entra na receita dele mesmo.'
          : `“${name}” já leva este produto na receita dele. Tire um dos dois.`,
      );
    }
  }
}
