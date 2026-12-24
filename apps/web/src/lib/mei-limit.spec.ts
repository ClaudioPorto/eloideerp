import { expect, it } from 'vitest';
import { limitHeadline } from './mei-limit';
import type { MeiLimit } from './session';

const LIMIT: MeiLimit = {
  amount: '81000.00',
  months: 12,
  usedPercent: '80.5',
  remaining: '15795.00',
  status: 'NEAR',
  tolerancePercent: 20,
  legalBasis: 'LC 123/2006',
  sourceUrl: 'https://example.com',
};

it('diz quanto do limite foi usado', () => {
  expect(limitHeadline(LIMIT)).toBe('Você usou 80,5% do limite do MEI');
});

it.each(['EXCEEDED', 'EXCEEDED_TOLERANCE'] as const)('em %s, diz quanto passou', (status) => {
  const headline = limitHeadline({ ...LIMIT, status, remaining: '-0.01' });
  expect(headline).toMatch(/^Você passou do limite do MEI em R\$\s0,01$/);
});
