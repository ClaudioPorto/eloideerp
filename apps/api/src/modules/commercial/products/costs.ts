import { Prisma } from '../../../generated/prisma/client.ts';
import type { TenantTransaction } from '../../../shared/database/database.service.ts';

export interface CostProduct {
  id: string;
  /** Informado pela empresa. */
  cost: Prisma.Decimal | null;
  /** Preço do fornecedor principal, por unidade do produto. */
  supplierCost: Prisma.Decimal | null;
  recipeYield: Prisma.Decimal | null;
  recipe: { componentId: string; quantity: Prisma.Decimal }[];
}

export interface Costing {
  /** De cada unidade do produto. `null` se falta algum custo. */
  unit: Prisma.Decimal | null;
  /** Quanto cada insumo custa em uma unidade do produto. */
  items: { productId: string; cost: Prisma.Decimal | null }[];
}

/**
 * Custo de cada produto e serviço. Com ficha técnica, é a soma dos insumos, dividida pelo
 * rendimento da receita.
 *
 * É uma conta intermediária, sem arredondar: quem arredonda é o valor final (ADR-0006).
 */
export function costingOf(products: Iterable<CostProduct>): Map<string, Costing> {
  const byId = new Map([...products].map((product) => [product.id, product]));
  const known = new Map<string, Costing>();
  const costOf = (id: string): Costing => {
    const done = known.get(id);
    if (done) return done;
    const { cost, supplierCost, recipeYield, recipe } = byId.get(id)!;
    const items = recipeYield
      ? recipe.map(({ componentId, quantity }) => {
          const cost = costOf(componentId).unit?.times(quantity).div(recipeYield) ?? null;
          return { productId: componentId, cost };
        })
      : [];
    const unit = recipeYield ? sum(items) : (cost ?? supplierCost);
    const costing = { unit, items };
    known.set(id, costing);
    return costing;
  };
  for (const id of byId.keys()) costOf(id);
  return known;
}

const sum = (items: Costing['items']) =>
  items.reduce<Prisma.Decimal | null>(
    (total, { cost }) => total && cost && total.plus(cost),
    new Prisma.Decimal(0),
  );

/** Um custo depende dos outros cadastros, pelas receitas: lê todos os da empresa. */
export async function costsOf(tx: TenantTransaction, tenantId: string, companyId: string) {
  const products = await tx.product.findMany({
    where: { tenantId, companyId },
    select: {
      id: true,
      cost: true,
      recipeYield: true,
      supplierId: true,
      recipe: { select: { componentId: true, quantity: true }, orderBy: { position: 'asc' } },
      suppliers: { select: { contactId: true, price: true, packageQuantity: true } },
    },
  });
  return costingOf(
    products.map(({ suppliers, supplierId, ...product }) => {
      const main = suppliers.find(({ contactId }) => contactId === supplierId);
      return { ...product, supplierCost: main?.price?.div(main.packageQuantity ?? 1) ?? null };
    }),
  );
}

/** Seis casas: o centavo não mostra quanto custa um km. */
export const unitCostToJson = (cost: Prisma.Decimal | null) =>
  cost && cost.toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_EVEN).toFixed();

export const costingToJson = ({ unit, items }: Costing) => ({
  unit: unitCostToJson(unit),
  items: items.map(({ productId, cost }) => ({ productId, cost: unitCostToJson(cost) })),
});
