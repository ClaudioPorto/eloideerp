import { expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import { commissionOf } from './commission.ts';

it.each([
  ['80', '40', '32.00'],
  ['100', '12.5', '12.50'],
  // O meio centavo vai para o par mais próximo (ADR-0006).
  ['0.10', '45', '0.04'],
  ['0.10', '55', '0.06'],
  ['99.99', '33.33', '33.33'],
  ['59.90', '100', '59.90'],
])('de %s reais a %s%% é %s', (amount, rate, expected) => {
  const commission = commissionOf(new Prisma.Decimal(amount), new Prisma.Decimal(rate));
  expect(commission.toFixed(2)).toBe(expected);
});
