import { expect, it } from 'vitest';
import { daysLeft, formatDaysLeft, outlookOf, reasonsOf } from './forecast';
import type { Product } from './session';

const product = (change: Partial<Product> = {}): Product => ({
  id: 'lata',
  name: 'Lata',
  kind: 'PRODUCT',
  forSale: true,
  price: null,
  cost: null,
  profitPercent: null,
  costing: { unit: null, items: [] },
  tracksStock: true,
  unit: 'UNIT',
  content: null,
  literWeight: null,
  recipe: null,
  minStock: null,
  stock: '10',
  onOrder: '0',
  forecast: {
    daily: '1.333334',
    historyDays: 45,
    isInitial: false,
    deliveryDays: 7,
    coverDays: 14,
    reorderAt: '12',
    ideal: '22',
  },
  createdAt: '2026-12-26T12:00:00.000Z',
  supplier: null,
  suppliers: [],
  archived: false,
  ...change,
});

/** As mesmas contas são testadas no app. */
it('diz quanto deve sair e faltar em 7, 15 e 30 dias', () => {
  expect(outlookOf(product())).toEqual([
    { days: 7, use: '10', missing: '0' },
    { days: 15, use: '21', missing: '11' },
    { days: 30, use: '41', missing: '31' },
  ]);
  expect(outlookOf(product({ stock: '-1', onOrder: '12' }))[1]?.missing).toBe('10');
  expect(outlookOf(product({ unit: 'KILOGRAM' }))[0]?.use).toBe('9.334');
  expect(outlookOf(product({ forecast: null }))).toEqual([]);
});

it('diz para quantos dias o estoque dá', () => {
  expect(daysLeft(product())).toBe(7);
  expect(daysLeft(product({ stock: '-3' }))).toBe(0);
  expect(daysLeft(product({ stock: null }))).toBeNull();
  const texts = ['10', '2', '1', '0'].map((stock) => formatDaysLeft(product({ stock })));
  expect(texts).toEqual(['7 dias', '1 dia', 'Menos de 1 dia', 'Acabou']);
  expect(daysLeft(product({ forecast: null }))).toBeNull();
});

it('explica a sugestão', () => {
  expect(reasonsOf(product())).toEqual([
    'Você ainda não informou o prazo do fornecedor, então a conta usa 7 dias.',
    'O ideal dá para cerca de 14 dias, com uma folga para os dias em que sai mais.',
    `O sistema avisa para repor quando chegar a 12 un.`,
  ]);
  const main = { id: 'a', name: 'Atacado' };
  const forecast = {
    ...product().forecast!,
    deliveryDays: 1,
    quality: null,
    historyDays: 1,
    isInitial: true,
  };
  const offer = {
    ...main,
    package: null,
    price: null,
    minQuantity: null,
    deliveryDays: 0,
    quality: null,
  };
  expect(
    reasonsOf(product({ forecast, minStock: '5', supplier: main, suppliers: [offer] })),
  ).toEqual([
    'O fornecedor entrega em 1 dia.',
    'O ideal dá para cerca de 14 dias, com uma folga para os dias em que sai mais.',
    `Você escolheu ser avisado em 5 un. Pela previsão, seria em 12 un.`,
    'Sugestão inicial: só há 1 dia de uso registrado. Ela melhora conforme você vende e produz.',
  ]);
});
