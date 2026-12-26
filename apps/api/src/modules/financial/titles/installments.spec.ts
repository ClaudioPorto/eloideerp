import { describe, expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import { dueDateAfter, invoiceDueDate, monthsBetween, splitAmount } from './installments.ts';

const split = (amount: string, count: number) =>
  splitAmount(new Prisma.Decimal(amount), count).map((part) => part.toFixed(2));

describe('valor das parcelas', () => {
  it.each([
    ['100', 3, ['33.34', '33.33', '33.33']],
    ['200', 3, ['66.67', '66.67', '66.66']],
    ['90.30', 3, ['30.10', '30.10', '30.10']],
    ['0.02', 2, ['0.01', '0.01']],
  ])('%s em %i vezes', (amount, count, expected) => {
    expect(split(amount, count)).toEqual(expected);
  });

  it('a soma é exata mesmo no maior valor aceito', () => {
    const amount = new Prisma.Decimal('9999999999999.99');
    const sum = splitAmount(amount, 60).reduce((total, part) => total.plus(part));
    expect(sum.toFixed(2)).toBe('9999999999999.99');
  });
});

describe('vencimento das parcelas', () => {
  it.each([
    ['2025-02-10', 0, '2025-02-10'],
    ['2025-11-10', 2, '2026-01-10'],
    ['2025-01-31', 1, '2025-02-28'],
    ['2025-01-31', 2, '2025-03-31'],
    ['2025-01-31', 3, '2025-04-30'],
    ['2028-01-30', 1, '2028-02-29'],
  ])('%s mais %i meses é %s', (first, months, expected) => {
    expect(dueDateAfter(first, months)).toBe(expected);
  });
});

describe('fatura da compra', () => {
  // As mesmas datas são testadas na web e no app.
  it.each([
    ['2026-12-24', 25, 5, '2027-01-05'],
    ['2026-12-25', 25, 5, '2027-02-05'],
    ['2026-12-02', 3, 10, '2026-12-10'],
    ['2026-12-03', 3, 10, '2027-01-10'],
    ['2027-02-27', 31, 10, '2027-03-10'],
    ['2027-02-28', 31, 10, '2027-04-10'],
    ['2027-01-20', 20, 31, '2027-02-28'],
  ])('compra em %s, fecha dia %i e vence dia %i', (date, closingDay, dueDay, expected) => {
    expect(invoiceDueDate(date, { closingDay, dueDay })).toBe(expected);
  });
});

it('conta os meses entre duas datas, mesmo com a virada do ano', () => {
  expect(monthsBetween('2026-11-30', '2027-02-28')).toBe(3);
  expect(monthsBetween('2026-11-01', '2026-11-30')).toBe(0);
});
