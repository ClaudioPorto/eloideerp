import { expect, it } from 'vitest';
import { obligationName } from './obligations';

it('dá nome à obrigação pelo período', () => {
  expect(obligationName({ obligation: 'DAS', period: '2026-12-01' })).toBe(
    'DAS de dezembro de 2026',
  );
  expect(obligationName({ obligation: 'DASN_SIMEI', period: '2026-01-01' })).toBe(
    'Declaração anual de 2026',
  );
});
