import { expect, it } from 'vitest';
import { resultItems } from './result';

it('mostra juros e descontos depois das categorias, com nome conforme o lado', () => {
  const items = resultItems({
    income: '4.00',
    expense: '3.50',
    result: '0.50',
    categories: [{ id: 'a', name: 'Vendas', kind: 'INCOME', amount: '0.00' }],
    adjustments: [
      { type: 'LATE_FEE', kind: 'INCOME', amount: '3.00' },
      { type: 'DISCOUNT', kind: 'INCOME', amount: '1.00' },
      { type: 'LATE_FEE', kind: 'EXPENSE', amount: '1.50' },
      { type: 'DISCOUNT', kind: 'EXPENSE', amount: '2.00' },
    ],
  });
  expect(items.map(({ name, kind }) => [name, kind])).toEqual([
    ['Vendas', 'INCOME'],
    ['Juros e multas recebidos', 'INCOME'],
    ['Descontos obtidos', 'INCOME'],
    ['Juros e multas pagos', 'EXPENSE'],
    ['Descontos concedidos', 'EXPENSE'],
  ]);
  expect(new Set(items.map(({ id }) => id)).size).toBe(5);
});

it('sem dados, não mostra nada', () => {
  expect(resultItems(null)).toEqual([]);
});
