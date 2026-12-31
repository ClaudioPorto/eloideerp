import { describe, expect, it } from 'vitest';
import { findCandidates, suggestPairs } from './pairing.ts';

const item = (id: string, date: string, amount = '-10.00') => ({ id, date, amount });

describe('suggestPairs', () => {
  it('casa pelo valor com sinal, e a data mais próxima escolhe primeiro', () => {
    const lines = [item('l1', '2025-01-10'), item('l2', '2025-01-12')];
    const records = [item('r1', '2025-01-12'), item('r2', '2025-01-12', '10.00')];
    expect([...suggestPairs(lines, records)]).toEqual([['l2', 'r1']]);
  });

  it('não usa o mesmo registro em duas linhas iguais', () => {
    const lines = [item('l1', '2025-01-10'), item('l2', '2025-01-10')];
    const records = [item('r1', '2025-01-10'), item('r2', '2025-01-11')];
    expect([...suggestPairs(lines, records)]).toEqual([
      ['l1', 'r1'],
      ['l2', 'r2'],
    ]);
  });

  it('aceita até cinco dias de diferença, também na virada do ano', () => {
    expect(suggestPairs([item('l', '2025-01-02')], [item('r', '2024-12-28')]).get('l')).toBe('r');
    expect(suggestPairs([item('l', '2025-01-03')], [item('r', '2024-12-28')]).size).toBe(0);
  });
});

it('findCandidates traz os de mesmo valor, do mais próximo ao mais distante, até 60 dias', () => {
  const candidates = findCandidates([
    item('longe', '2025-03-12'),
    item('limite', '2025-03-11'),
    item('perto', '2025-01-08'),
    item('outro', '2025-01-10', '-10.01'),
  ]);
  expect(candidates(item('l', '2025-01-10')).map(({ id }) => id)).toEqual(['perto', 'limite']);
});
