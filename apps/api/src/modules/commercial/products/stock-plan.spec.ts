import { expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import { consume, type PlanProduct, recipeNeeds } from './stock-plan.ts';

const decimal = (value: string) => new Prisma.Decimal(value);

const product = (
  id: string,
  stock: string | null,
  makes?: string,
  recipe: Record<string, string> = {},
  whole = false,
): [string, PlanProduct] => [
  id,
  {
    id,
    whole,
    stock: stock === null ? null : decimal(stock),
    recipeYield: makes ? decimal(makes) : null,
    recipe: Object.entries(recipe).map(([componentId, quantity]) => ({
      componentId,
      quantity: decimal(quantity),
    })),
  },
];

/** Dois quilos de bolo levam 1 de farinha, 0,4 de recheio e água, que ninguém controla. */
const bakery = (cake: string | null, filling: string | null) =>
  new Map([
    product('bolo', cake, '2', { farinha: '1', recheio: '0.4', água: '0.6' }),
    product('recheio', filling, '1', { leite: '0.5', farinha: '0.1' }),
    product('farinha', '1'),
    product('leite', '3'),
    product('água', null),
  ]);

const used = (products: Map<string, PlanProduct>, ...demands: [string, string][]) =>
  Object.fromEntries(
    [
      ...consume(
        products,
        demands.map(([productId, quantity]) => ({ productId, quantity: decimal(quantity) })),
      ),
    ].map(([id, quantity]) => [id, quantity.toFixed()]),
  );

// As mesmas contas são testadas na web e no app.
it('usa primeiro o que está pronto', () => {
  expect(used(bakery('5', '1'), ['bolo', '4'])).toEqual({ bolo: '4' });
});

it('no que falta, segue a receita e a receita de dentro dela', () => {
  // Faltam 4 kg de bolo: 2 de farinha e 0,8 de recheio, dos quais 0,3 estão prontos.
  expect(used(bakery('1', '0.3'), ['bolo', '5'])).toEqual({
    bolo: '1',
    farinha: '2.05',
    recheio: '0.3',
    leite: '0.25',
  });
});

it('sem controlar o pronto, tudo sai pela receita', () => {
  expect(used(bakery(null, null), ['bolo', '1'])).toEqual({ farinha: '0.52', leite: '0.1' });
});

it('dois itens não usam o mesmo estoque, e um saldo negativo não conta como pronto', () => {
  expect(used(bakery('3', '-1'), ['bolo', '2'], ['bolo', '2'])).toEqual({
    bolo: '3',
    farinha: '0.52',
    leite: '0.1',
  });
});

/** Cada pudim leva meia lata de leite condensado; cada musse, um terço. */
const puddings = (cans: string) =>
  new Map([
    product('pudim', null, '1', { lata: '0.5' }),
    product('musse', null, '1', { lata: '0.333333' }),
    product('torta', null, '1', { lata: '0.666667' }),
    product('lata', cans, undefined, {}, true),
  ]);

it('o que conta em unidades sai inteiro, pelo total', () => {
  expect(used(puddings('12'), ['pudim', '1'])).toEqual({ lata: '1' });
  expect(used(puddings('12'), ['pudim', '2'])).toEqual({ lata: '1' });
  expect(used(puddings('12'), ['pudim', '3'])).toEqual({ lata: '2' });
  expect(used(puddings('12'), ['pudim', '1'], ['musse', '1'])).toEqual({ lata: '1' });
  expect(used(puddings('0'), ['pudim', '1'], ['musse', '2'])).toEqual({ lata: '2' });
});

it('um arredondamento da receita não abre outra unidade', () => {
  expect(used(puddings('12'), ['musse', '3'])).toEqual({ lata: '1' });
  expect(used(puddings('12'), ['torta', '3'])).toEqual({ lata: '2' });
});

it('uma receita que não fecha é arredondada em seis casas', () => {
  const needs = recipeNeeds(
    [{ componentId: 'sal', quantity: decimal('0.005') }],
    decimal('3'),
    decimal('1'),
  );
  expect(needs.map(({ quantity }) => quantity.toFixed())).toEqual(['0.001667']);
});
