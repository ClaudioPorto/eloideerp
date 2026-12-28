import { expect, it } from 'vitest';
import { spentByCategory } from './by-category';

it('soma as saídas por categoria, sem entradas nem estornos', () => {
  const rent = { id: 'a', name: 'Aluguel' };
  const food = { id: 'b', name: 'Ingredientes' };
  const reversal = { reason: 'Engano' } as never;
  expect(
    spentByCategory([
      { kind: 'EXPENSE', amount: '0.10', category: rent, reversal: null },
      { kind: 'EXPENSE', amount: '0.20', category: rent, reversal: null },
      { kind: 'EXPENSE', amount: '50.00', category: rent, reversal },
      { kind: 'INCOME', amount: '70.00', category: food, reversal: null },
      { kind: 'EXPENSE', amount: '8.00', category: food, reversal: null },
    ]),
  ).toEqual([
    { id: 'a', name: 'Aluguel', amount: '0.30' },
    { id: 'b', name: 'Ingredientes', amount: '8.00' },
  ]);
});
