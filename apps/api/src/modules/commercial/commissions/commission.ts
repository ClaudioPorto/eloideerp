import type { Prisma } from '../../../generated/prisma/client.ts';
import { roundMoney } from '../../../shared/money/money.ts';

/** Comissão de um serviço, arredondada para centavos antes de somar com as outras. */
export const commissionOf = (amount: Prisma.Decimal, rate: Prisma.Decimal): Prisma.Decimal =>
  roundMoney(amount.times(rate).dividedBy(100));
