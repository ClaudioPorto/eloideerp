import { describe, expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import { useOfLimit } from './mei-limit.ts';

const decimal = (value: string) => new Prisma.Decimal(value);
const RULE = {
  annualAmount: decimal('110000'),
  monthlyAmount: decimal('9166.67'),
  tolerancePercent: 20,
};
const use = (revenue: string, startedOn = '2024-03-15') =>
  useOfLimit(RULE, 2027, startedOn, decimal(revenue));

describe('situação', () => {
  it.each([
    ['0', 'WITHIN', '0'],
    ['87999.99', 'WITHIN', '79.9'],
    ['88000', 'NEAR', '80'],
    ['109999.99', 'NEAR', '99.9'],
    ['110000', 'NEAR', '100'],
    ['110000.01', 'EXCEEDED', '100'],
    ['132000', 'EXCEEDED', '120'],
    ['132000.01', 'EXCEEDED_TOLERANCE', '120'],
  ])('com receita de %s, é %s', (revenue, status, usedPercent) => {
    const result = use(revenue);
    expect(result.status).toBe(status);
    expect(result.usedPercent.toString()).toBe(usedPercent);
  });

  it('o que resta fica negativo depois do limite', () => {
    expect(use('110000.01').remaining.toString()).toBe('-0.01');
  });
});

describe('limite do ano', () => {
  it.each([
    ['2026-12-31', 12, '110000'],
    ['2027-01-01', 12, '110000'],
    ['2027-01-31', 12, '110000'],
    ['2027-02-28', 11, '100833.37'],
    ['2027-12-31', 1, '9166.67'],
  ])('aberto em %s, conta %i meses', (startedOn, months, amount) => {
    const result = use('0', startedOn);
    expect(result.months).toBe(months);
    expect(result.amount.toString()).toBe(amount);
  });
});
