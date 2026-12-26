import { Prisma } from '../../../generated/prisma/client.ts';

export interface PlanProduct {
  id: string;
  /** `null` se o estoque do produto não é controlado. */
  stock: Prisma.Decimal | null;
  /** `null` se não tem ficha técnica. */
  recipeYield: Prisma.Decimal | null;
  recipe: { componentId: string; quantity: Prisma.Decimal }[];
}

export interface Demand {
  productId: string;
  quantity: Prisma.Decimal;
}

const ZERO = new Prisma.Decimal(0);

/** Casas de `stock_movement.quantity`. */
const DECIMALS = 6;

/**
 * Quanto sai do estoque de cada produto para atender `demands`. Usa primeiro o que está pronto; no
 * que faltar, segue a receita, em quantos níveis houver. O que não tem receita sai mesmo sem haver
 * bastante, e o saldo negativo é o que falta comprar. O que não é controlado não sai de lugar nenhum.
 */
export function consume(
  products: ReadonlyMap<string, PlanProduct>,
  demands: Demand[],
): Map<string, Prisma.Decimal> {
  const used = new Map<string, Prisma.Decimal>();
  const take = ({ productId, quantity }: Demand) => {
    const { stock, recipeYield, recipe } = products.get(productId)!;
    const already = used.get(productId) ?? ZERO;
    const ready = Prisma.Decimal.max(ZERO, (stock ?? ZERO).minus(already));
    const taken = recipeYield ? Prisma.Decimal.min(ready, quantity) : quantity;
    if (stock && taken.gt(0)) used.set(productId, already.plus(taken));
    if (!recipeYield) return;
    recipeNeeds(recipe, recipeYield, quantity.minus(taken)).forEach(take);
  };
  demands.forEach(take);
  return used;
}

/** O que a receita pede para fazer `quantity`. */
export const recipeNeeds = (
  recipe: PlanProduct['recipe'],
  recipeYield: Prisma.Decimal,
  quantity: Prisma.Decimal,
): Demand[] =>
  recipe
    .map((item) => ({
      productId: item.componentId,
      quantity: item.quantity
        .times(quantity)
        .div(recipeYield)
        .toDecimalPlaces(DECIMALS, Prisma.Decimal.ROUND_HALF_EVEN),
    }))
    .filter((need) => need.quantity.gt(0));
