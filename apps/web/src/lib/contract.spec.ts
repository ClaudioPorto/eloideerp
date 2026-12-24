import { expect, it } from 'vitest';
import { contractTerm } from './contract';

const validFrom = '2026-12-24T12:00:00.000Z';

it('mostra o último dia que vale, e não o dia em que o prazo já acabou', () => {
  const contract = { validFrom, validTo: '2028-01-01T03:00:00.000Z' };
  expect(contractTerm(contract)).toBe('Vale até 31/12/2027, inclusive.');
});

it('distingue contrato sem prazo de acesso inicial', () => {
  expect(contractTerm({ validFrom, validTo: null })).toBe('Sem prazo para acabar.');
  expect(contractTerm(null)).toBe('Acesso inicial, sem contrato e sem prazo.');
});
