import { expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import { lineTotal, quoteTotal } from './quote-total.ts';

const line = (quantity: string, unitPrice: string) => ({
  quantity: new Prisma.Decimal(quantity),
  unitPrice: new Prisma.Decimal(unitPrice),
});

it('arredonda cada linha, com o meio centavo para o par', () => {
  expect(lineTotal(line('0.5', '0.01')).toFixed(2)).toBe('0.00');
  expect(lineTotal(line('0.5', '0.03')).toFixed(2)).toBe('0.02');
  expect(lineTotal(line('1.333', '10.00')).toFixed(2)).toBe('13.33');
});

it('soma as linhas já arredondadas e tira o desconto', () => {
  const items = [line('0.333', '1.00'), line('0.333', '1.00'), line('2', '45.90')];
  expect(quoteTotal(items, new Prisma.Decimal('2.46')).toFixed(2)).toBe('90.00');
});
