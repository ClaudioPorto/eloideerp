import { expect, it } from 'vitest';
import { resultInsights } from './insights';
import type { Result } from './session';

const result = (income: string, expenses: Record<string, string>, left: string): Result => ({
  income,
  expense: Object.values(expenses)
    .reduce((sum, amount) => sum + Number(amount), 0)
    .toFixed(2),
  result: left,
  categories: Object.entries(expenses).map(([name, amount]) => ({
    ...{ id: name, name, kind: 'EXPENSE', parentId: null, amount, total: amount },
  })) as Result['categories'],
  adjustments: [],
});

// O `Intl` separa "R$" do número com um espaço que não quebra.
const texts = (...args: Parameters<typeof resultInsights>) =>
  resultInsights(...args).map(({ tone, text }) => [tone, text.replaceAll('\u00a0', ' ')]);

it('resume um mês bom e aponta o que mais cresceu', () => {
  const now = result('1000.00', { Aluguel: '300.00', Luz: '100.00' }, '600.00');
  const before = result('800.00', { Aluguel: '300.00', Luz: '40.00' }, '460.00');
  expect(texts(now, before, 'o mês anterior')).toEqual([
    ['good', 'Sobraram R$ 600,00: 60% das receitas.'],
    ['good', 'As receitas cresceram 25% em comparação com o mês anterior.'],
    ['info', 'O maior gasto é Aluguel: 75% das despesas.'],
    ['warning', 'Luz foi a despesa que mais cresceu: R$ 60,00 a mais.'],
  ]);
});

it('avisa do prejuízo e não compara sem o período anterior', () => {
  const now = result('100.00', { Aluguel: '300.00' }, '-200.00');
  expect(texts(now, null, 'o mês anterior')).toEqual([
    ['warning', 'As despesas passaram das receitas em R$ 200,00.'],
  ]);
});

it('não diz nada sem movimento', () => {
  expect(texts(result('0.00', {}, '0.00'), null, 'o mês anterior')).toEqual([]);
});
