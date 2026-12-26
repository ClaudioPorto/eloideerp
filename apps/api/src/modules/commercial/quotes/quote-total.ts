import { Prisma } from '../../../generated/prisma/client.ts';
import { roundMoney } from '../../../shared/money/money.ts';

export interface QuoteLine {
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
}

/** Cada linha é arredondada sozinha, para a soma bater com o que o cliente lê. */
export const lineTotal = ({ quantity, unitPrice }: QuoteLine): Prisma.Decimal =>
  roundMoney(quantity.times(unitPrice));

export const quoteTotal = (items: QuoteLine[], discount: Prisma.Decimal): Prisma.Decimal =>
  items.reduce((sum, item) => sum.plus(lineTotal(item)), new Prisma.Decimal(0)).minus(discount);
