import { Prisma } from '../../../generated/prisma/client.ts';
import { moneyToJson, roundMoney } from '../../../shared/money/money.ts';
import { unitCostToJson } from '../products/costs.ts';

export interface QuoteLine {
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
}

/** Cada linha é arredondada sozinha, para a soma bater com o que o cliente lê. */
export const lineTotal = ({ quantity, unitPrice }: QuoteLine): Prisma.Decimal =>
  roundMoney(quantity.times(unitPrice));

export const quoteTotal = (items: QuoteLine[], discount: Prisma.Decimal): Prisma.Decimal =>
  items.reduce((sum, item) => sum.plus(lineTotal(item)), new Prisma.Decimal(0)).minus(discount);

/**
 * Custo e lucro, no total e, se há viagem, por km. O que não tem custo conhecido fica de fora.
 * Arredonda uma vez, no fim. Por km são seis casas: o centavo não mostra a diferença.
 */
export function resultOf(
  total: Prisma.Decimal,
  items: { quantity: Prisma.Decimal; unitCost: Prisma.Decimal | null }[],
  trips: Prisma.Decimal[],
) {
  const cost = roundMoney(
    sum(items.map(({ quantity, unitCost }) => unitCost?.times(quantity) ?? ZERO)),
  );
  const profit = total.minus(cost);
  const kilometers = sum(trips);
  const each = (amount: Prisma.Decimal) => unitCostToJson(amount.div(kilometers))!;
  return {
    cost: moneyToJson(cost),
    profit: moneyToJson(profit),
    perKm: kilometers.isZero()
      ? null
      : {
          kilometers: kilometers.toFixed(),
          price: each(total),
          cost: each(cost),
          profit: each(profit),
        },
  };
}

const ZERO = new Prisma.Decimal(0);
const sum = (values: Prisma.Decimal[]) => values.reduce((a, b) => a.plus(b), ZERO);
