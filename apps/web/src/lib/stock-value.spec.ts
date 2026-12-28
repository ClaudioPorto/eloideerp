import { expect, it } from 'vitest';
import type { Product } from './session';
import { stockInsights, stockValue, totalStockValue, valuedProducts } from './stock-value';

const NOW = new Date('2026-12-28T12:00:00Z');

const product = (name: string, stock: string | null, unit: string | null, change = {}) =>
  ({
    ...{ id: name, name, stock, costing: { unit, items: [] }, unit: 'UNIT' },
    ...{ minStock: null, forecast: null, recipe: null, archived: false },
    createdAt: '2026-12-20T12:00:00.000Z',
    ...change,
  }) as unknown as Product;

it('vale o estoque pelo custo, com centavos exatos', () => {
  expect(stockValue(product('Farinha', '2.5', '5.21'))).toBe('13.02');
  expect(stockValue(product('Fita', '3', '0.333333'))).toBe('1.00');
  expect(stockValue(product('Falta', '-2', '5.00'))).toBe('0.00');
  expect(stockValue(product('Sem custo', '2', null))).toBeNull();
  expect(stockValue(product('Sem estoque', null, '5.00'))).toBeNull();
});

it('soma e ordena os que valem algo', () => {
  const products = [
    product('Fita', '3', '1.00'),
    product('Zerado', '0', '9.00'),
    product('Farinha', '2', '5.00'),
  ];
  expect(totalStockValue(products)).toBe('13.00');
  expect(valuedProducts(products).map(({ name }) => name)).toEqual(['Farinha', 'Fita']);
});

it('aponta o que repor, o que concentra o valor, o que está parado e o que não tem custo', () => {
  const old = { createdAt: '2026-01-10T12:00:00.000Z' };
  const texts = stockInsights(
    [
      product('Farinha', '2', '5.00', old),
      product('Fita', '10', '1.00', { minStock: '10' }),
      product('Mel', '1', null, old),
      product('Sal', null, null),
    ],
    NOW,
  ).map(({ text }) => text.replaceAll('\u00a0', ' '));
  expect(texts).toEqual([
    '1 produto precisa de reposição: 33,3% do estoque.',
    'Farinha concentra 50% do valor em estoque.',
    '1 produto quase não saiu nos últimos 90 dias: R$ 10,00 parados.',
    '1 produto está sem custo e fica fora do valor em estoque.',
  ]);
  expect(stockInsights([product('Sal', null, null)], NOW)).toEqual([]);
});
