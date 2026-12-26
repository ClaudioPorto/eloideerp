import { Prisma } from '../../../generated/prisma/client.ts';

export interface PlanProduct {
  id: string;
  /** Se conta em unidades, que saem inteiras. Um serviço não: meia hora é meia hora. */
  whole: boolean;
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
 *
 * O que conta em unidades sai inteiro: 150 ml de uma lata de 300 ml gastam a lata. A conta é sobre o
 * total, e não por receita: duas de 150 ml também gastam uma lata só.
 */
export function consume(
  products: ReadonlyMap<string, PlanProduct>,
  demands: Demand[],
): Map<string, Prisma.Decimal> {
  const used = new Map<string, Prisma.Decimal>();
  const asked = new Map<string, Prisma.Decimal>();
  const take = (demand: Demand) => {
    const { productId } = demand;
    const { whole, stock, recipeYield, recipe } = products.get(productId)!;
    const before = asked.get(productId) ?? ZERO;
    const total = before.plus(demand.quantity);
    asked.set(productId, total);
    const quantity = whole ? wholeUnits(total).minus(wholeUnits(before)) : demand.quantity;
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

/** Um terço de lata, três vezes, é uma lata: a sobra da quarta casa em diante não abre outra. */
export const wholeUnits = (quantity: Prisma.Decimal): Prisma.Decimal =>
  quantity.toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP).ceil();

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
