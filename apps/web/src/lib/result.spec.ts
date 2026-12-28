import { expect, it } from 'vitest';
import { resultItems } from './result';
import type { Result } from './session';

const line = (id: string, name: string, parentId: string | null, amount: string, total = amount) =>
  ({ id, name, kind: 'EXPENSE', parentId, amount, total }) as const;

const RESULT: Result = {
  income: '4.00',
  expense: '78.50',
  result: '-74.50',
  categories: [
    line('casa', 'Casa', null, '30.00'),
    line('manutencao', 'Manutenção', null, '5.00', '45.00'),
    line('oleo', 'Troca de óleo', 'manutencao', '40.00'),
    { ...line('vendas', 'Vendas', null, '0.00'), kind: 'INCOME' },
  ],
  adjustments: [
    { type: 'LATE_FEE', kind: 'INCOME', amount: '3.00' },
    { type: 'DISCOUNT', kind: 'INCOME', amount: '1.00' },
    { type: 'LATE_FEE', kind: 'EXPENSE', amount: '1.50' },
    { type: 'DISCOUNT', kind: 'EXPENSE', amount: '2.00' },
  ],
};

it('mostra juros e descontos com nome conforme o lado, do maior para o menor', () => {
  expect(resultItems(RESULT, 'INCOME').map(({ name }) => name)).toEqual([
    'Juros e multas recebidos',
    'Descontos obtidos',
    'Vendas',
  ]);
  const expenses = resultItems(RESULT, 'EXPENSE');
  expect(expenses.map(({ name }) => name)).toEqual([
    'Manutenção',
    'Casa',
    'Descontos concedidos',
    'Juros e multas pagos',
  ]);
  expect(new Set(expenses.map(({ id }) => id)).size).toBe(4);
});

it('a categoria pai traz o total e, dentro, o detalhe que fecha com ele', () => {
  const [care, home] = resultItems(RESULT, 'EXPENSE');
  expect(care).toMatchObject({
    amount: '45.00',
    children: [
      { name: 'Troca de óleo', amount: '40.00' },
      { name: 'Direto em Manutenção', amount: '5.00' },
    ],
  });
  expect(home?.children).toEqual([]);
});

it('sem dados, não mostra nada', () => {
  expect(resultItems(null, 'INCOME')).toEqual([]);
});
