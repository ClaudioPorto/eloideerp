import { expect, it } from 'vitest';
import { trialEnd } from './trial.ts';

it('o teste acaba no fim do último dia, no horário de Brasília', () => {
  // Ainda é dia 31 no Brasil.
  const now = new Date('2027-01-01T01:00:00Z');
  expect(trialEnd(90, now)).toEqual(new Date('2027-04-01T03:00:00Z'));
  expect(trialEnd(1, now)).toEqual(new Date('2027-01-02T03:00:00Z'));
});

it('sem dias definidos, não tem prazo', () => {
  expect(trialEnd(null)).toBeNull();
});
