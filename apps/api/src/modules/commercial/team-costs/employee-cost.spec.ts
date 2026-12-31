import { expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import { employeeCost } from './employee-cost.ts';

const decimal = (value: string) => new Prisma.Decimal(value);
const cost = (pay: string, employerPercent: string) =>
  Object.values(
    employeeCost(decimal(pay), {
      fgtsPercent: decimal('8'),
      employerPercent: decimal(employerPercent),
    }),
  ).map((amount) => amount.toFixed(2));

it.each([
  // 13º, terço de férias, FGTS, INSS da empresa e total.
  ['MEI, mínimo de 2026', '1621', '3', ['135.08', '45.03', '144.09', '54.03', '1999.23']],
  ['MEI, mínimo de 2027', '1743', '3', ['145.25', '48.42', '154.93', '58.10', '2149.70']],
  ['Simples', '3600', '0', ['300.00', '100.00', '320.00', '0.00', '4320.00']],
  ['sem salário', '0', '3', ['0.00', '0.00', '0.00', '0.00', '0.00']],
])('%s', (_, pay, employerPercent, expected) => {
  expect(cost(pay, employerPercent)).toEqual(expected);
});
