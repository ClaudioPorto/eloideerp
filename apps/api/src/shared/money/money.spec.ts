import { expect, it } from 'vitest';
import { Prisma } from '../../generated/prisma/client.ts';
import { moneySchema, moneyToJson } from './money.ts';

const schema = moneySchema('Valor inválido.');

it.each([
  ['0', '0.00'],
  ['-50.5', '-50.50'],
  ['9999999999999.99', '9999999999999.99'],
])('lê %s sem perder precisão', (value, expected) => {
  expect(moneyToJson(schema.parse(value))).toBe(expected);
});

it.each([1.5, '1,50', '1.005', '1e3', '12345678901234', 'NaN', '', ' 1'])('recusa %j', (value) => {
  expect(schema.safeParse(value).success).toBe(false);
});

it('soma sem erro de ponto flutuante', () => {
  expect(moneyToJson(new Prisma.Decimal('0.10').plus('0.20'))).toBe('0.30');
});
