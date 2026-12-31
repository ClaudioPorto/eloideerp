import { describe, expect, it } from 'vitest';
import type { Product } from './session';
import {
  alertText,
  canMake,
  consume,
  formatStock,
  measuresOf,
  packageSize,
  parseMeasured,
  recipeMeasures,
  recipeNeeds,
  shortages,
  stockAlert,
  toMeasured,
  toSmallMeasured,
  formatRecipe,
  entryMeasures,
  toRecipeMeasured,
  usersOf,
} from './stock';

const product = (
  id: string,
  stock: string | null,
  makes?: string,
  recipe: Record<string, string> = {},
): Product => ({
  id,
  name: id,
  kind: 'PRODUCT',
  forSale: false,
  price: null,
  cost: null,
  profitPercent: null,
  costing: { unit: null, items: [] },
  tracksStock: true,
  unit: 'KILOGRAM',
  content: null,
  literWeight: null,
  minStock: null,
  stock,
  onOrder: '0',
  forecast: null,
  createdAt: '2026-12-26T12:00:00.000Z',
  supplier: null,
  suppliers: [],
  archived: false,
  recipe: makes
    ? {
        yield: makes,
        items: Object.entries(recipe).map(([productId, quantity]) => ({ productId, quantity })),
      }
    : null,
});

/** Dois quilos de bolo levam 1 de farinha, 0,4 de recheio e água, que ninguém controla. */
const bakery = (cake: string | null, filling: string | null) => [
  product('bolo', cake, '2', { farinha: '1', recheio: '0.4', água: '0.6' }),
  product('recheio', filling, '1', { leite: '0.5', farinha: '0.1' }),
  product('farinha', '1'),
  product('leite', '3'),
  product('água', null),
];

const sell = (...quantities: string[]) =>
  quantities.map((quantity) => ({ productId: 'bolo', quantity }));

const used = (products: Product[], ...quantities: string[]) =>
  Object.fromEntries(
    consume(products, sell(...quantities)).map(({ productId, quantity }) => [productId, quantity]),
  );

// As mesmas contas são testadas na API.
describe('o que sai do estoque', () => {
  it('usa primeiro o que está pronto', () => {
    expect(used(bakery('5', '1'), '4')).toEqual({ bolo: '4' });
  });

  it('no que falta, segue a receita e a receita de dentro dela', () => {
    expect(used(bakery('1', '0.3'), '5')).toEqual({
      bolo: '1',
      farinha: '2.05',
      recheio: '0.3',
      leite: '0.25',
    });
  });

  it('sem controlar o pronto, tudo sai pela receita', () => {
    expect(used(bakery(null, null), '1')).toEqual({ farinha: '0.52', leite: '0.1' });
  });

  it('dois itens não usam o mesmo estoque, e um saldo negativo não conta como pronto', () => {
    expect(used(bakery('3', '-1'), '2', '2')).toEqual({ bolo: '3', farinha: '0.52', leite: '0.1' });
  });

  it('uma receita que não fecha é arredondada em seis casas', () => {
    const recipe = { yield: '3', items: [{ productId: 'sal', quantity: '0.005' }] };
    expect(recipeNeeds(recipe, '1')).toEqual([{ productId: 'sal', quantity: '0.001667' }]);
  });
});

/** Cada pudim leva meia lata; cada musse, um terço; cada torta, dois terços. */
const puddings = (cans: string) => [
  product('pudim', null, '1', { lata: '0.5' }),
  product('musse', null, '1', { lata: '0.333333' }),
  product('torta', null, '1', { lata: '0.666667' }),
  { ...product('lata', cans), unit: 'UNIT' as const },
];

it('o que conta em unidades sai inteiro, pelo total', () => {
  const cans = (...demands: [string, string][]) =>
    consume(
      puddings('12'),
      demands.map(([productId, quantity]) => ({ productId, quantity })),
    ).map(({ quantity }) => quantity);
  expect(cans(['pudim', '1'])).toEqual(['1']);
  expect(cans(['pudim', '2'])).toEqual(['1']);
  expect(cans(['pudim', '3'])).toEqual(['2']);
  expect(cans(['pudim', '1'], ['musse', '1'])).toEqual(['1']);
  // Um arredondamento da receita não abre outra unidade.
  expect(cans(['musse', '3'])).toEqual(['1']);
  expect(cans(['torta', '3'])).toEqual(['2']);
});

it('um serviço não se arredonda, e a ficha dele baixa os insumos', () => {
  const service = { kind: 'SERVICE', unit: 'UNIT' } as const;
  const products: Product[] = [
    { ...product('festa', null, '1', { montagem: '0.5', bolo: '2' }), ...service },
    { ...product('montagem', null, '1', { fita: '1' }), ...service },
    product('bolo', '10'),
    product('fita', '10'),
  ];
  expect(consume(products, [{ productId: 'festa', quantity: '1.5' }])).toEqual([
    { productId: 'fita', quantity: '0.75' },
    { productId: 'bolo', quantity: '3' },
  ]);
});

it('é insumo o que está na ficha técnica de um item ativo', () => {
  const cake = product('bolo', null, '1', { farinha: '1' });
  const names = (products: Product[]) => usersOf(products, 'farinha').map(({ name }) => name);
  expect(names([cake, product('farinha', null)])).toEqual(['bolo']);
  expect(names([{ ...cake, archived: true }])).toEqual([]);
});

it('com a lata de 300 ml, a receita é digitada em ml', () => {
  const can = {
    unit: 'UNIT',
    content: { quantity: '0.3', unit: 'LITER' },
    literWeight: null,
  } as const;
  const measures = recipeMeasures(can);
  expect(measures.map(({ label }) => label)).toEqual(['un', 'ml', 'L']);
  expect(parseMeasured('150', measures, 'ml', 6)).toBe('0.5');
  expect(parseMeasured('100', measures, 'ml', 6)).toBe('0.333333');
  expect(formatRecipe('0.333333', can)).toBe('100 ml');
  expect(formatRecipe('2', can)).toBe('2 un');
  expect(toRecipeMeasured('0.5', can)).toEqual({ quantity: '150', measure: 'ml' });
});

it('no que é contado em quilos, ml vira quilo pelo peso do litro', () => {
  const milk = { unit: 'KILOGRAM', content: null, literWeight: null } as const;
  expect(parseMeasured('150', recipeMeasures(milk), 'ml', 6)).toBe('0.15');
  const heavy = { ...milk, literWeight: '1.317' };
  expect(parseMeasured('150', recipeMeasures(heavy), 'ml', 6)).toBe('0.19755');
  // Uma caixa com 12 de 300 ml ou, com o peso, 12 de 395 g.
  expect(packageSize('12', { quantity: '300', measure: 'ml' }, milk)).toBe('3.6');
  expect(packageSize('12', { quantity: '395', measure: 'g' }, milk)).toBe('4.74');
  expect(packageSize('12', null, { ...milk, unit: 'UNIT' })).toBe('12');
  expect(packageSize('0', null, { ...milk, unit: 'UNIT' })).toBeNull();
  // A caixa de 1,5 litro não é uma e meia de 1 litro.
  expect(packageSize('1,5', null, { ...milk, unit: 'UNIT' })).toBeNull();
});

it('o que é cadastrado em litro continua em litro, com três casas', () => {
  const fuel: Product = { ...product('gasolina', '10'), unit: 'LITER' };
  expect(parseMeasured('45,123', entryMeasures(fuel), 'L')).toBe('45.123');
  expect(parseMeasured('45,1234', entryMeasures(fuel), 'L')).toBeNull();
  expect(packageSize('4', { quantity: '5', measure: 'L' }, fuel)).toBe('20');
  expect(packageSize('12', { quantity: '900', measure: 'ml' }, fuel)).toBe('10.8');
});

it('o que chega pode ser contado em caixas', () => {
  const can: Product = {
    ...product('lata', '0'),
    unit: 'UNIT',
    suppliers: [
      {
        ...{
          id: 'm',
          name: 'Mercado',
          price: null,
          minQuantity: null,
          deliveryDays: null,
          quality: null,
        },
        package: { name: 'caixa', quantity: '12' },
      },
    ],
  };
  expect(entryMeasures(can).map(({ label }) => label)).toEqual(['un', 'caixa (12 un)']);
  expect(parseMeasured('2', entryMeasures(can), 'caixa (12 un)')).toBe('24');
});

it('diz o que falta, somando o que já faltava', () => {
  const missing = (products: Product[], quantity: string) =>
    shortages(products, sell(quantity)).map(({ product, missing }) => [product.id, missing]);
  expect(missing(bakery('1', '0.3'), '5')).toEqual([['farinha', '1.05']]);
  expect(missing(bakery('5', null), '5')).toEqual([]);
  expect(missing([product('bolo', '-1')], '2')).toEqual([['bolo', '3']]);
});

it('diz quanto dá para fazer', () => {
  const products = bakery(null, null);
  // Cada quilo de bolo leva 0,52 de farinha, e há 1.
  expect(canMake(products, products[0]!.recipe!)).toBe('1.923');
  const free = { yield: '1', items: [{ productId: 'água', quantity: '1' }] };
  expect(canMake(products, free)).toBeNull();
});

it('mostra o estoque na unidade do cadastro, com até três casas', () => {
  expect(formatStock('2.5', 'KILOGRAM')).toBe('2,5 kg');
  expect(formatStock('0.25', 'KILOGRAM')).toBe('0,25 kg');
  expect(formatStock('45.123', 'LITER')).toBe('45,123 L');
  expect(formatStock('0.0004', 'KILOGRAM')).toBe('0,4 g');
  expect(formatStock('-0.25', 'LITER')).toBe('-0,25 L');
  expect(formatStock('0.001667', 'KILOGRAM')).toBe('0,002 kg');
  expect(formatStock('0', 'KILOGRAM')).toBe('0 kg');
  expect(formatStock('1200', 'UNIT')).toBe('1.200 un');
  expect(formatStock('0.5', 'UNIT')).toBe('0,5 un');
  expect(toMeasured('0.25', 'KILOGRAM')).toEqual({ quantity: '0,25', measure: 'kg' });
  expect(toSmallMeasured('0.25', 'KILOGRAM')).toEqual({ quantity: '250', measure: 'g' });
  expect(toMeasured('1200', 'UNIT')).toEqual({ quantity: '1200', measure: 'un' });
});

it('lê a quantidade na medida escolhida', () => {
  expect(parseMeasured('250', measuresOf('KILOGRAM'), 'g')).toBe('0.25');
  expect(parseMeasured('1,5', measuresOf('KILOGRAM'), 'kg')).toBe('1.5');
  expect(parseMeasured('1,5', measuresOf('METER'), 'cm')).toBe('0.015');
  expect(parseMeasured('0', measuresOf('UNIT'), 'un')).toBe('0');
  // Menos de um grama não cabe nas três casas.
  expect(parseMeasured('0,5', measuresOf('KILOGRAM'), 'g')).toBeNull();
  expect(parseMeasured('1.5', measuresOf('KILOGRAM'), 'kg')).toBeNull();
});

it('converte só dentro da mesma grandeza', () => {
  const labels = (unit: Product['unit']) => measuresOf(unit).map(({ label }) => label);
  expect(labels('TON')).toEqual(['t', 'kg', 'g']);
  expect(labels('KILOMETER')).toEqual(['km', 'm']);
  expect(labels('BOX')).toEqual(['cx']);
  expect(labels('DAY')).toEqual(['diária']);
  expect(parseMeasured('2', measuresOf('GRAM'), 'kg')).toBe('2000');
  expect(parseMeasured('750', measuresOf('KILOMETER'), 'm')).toBe('0.75');
  expect(parseMeasured('30', measuresOf('HOUR'), 'min')).toBe('0.5');
  // Uma escala que não é decimal se arredonda.
  expect(parseMeasured('10', measuresOf('HOUR'), 'min')).toBe('0.167');
  expect(parseMeasured('5', measuresOf('DOZEN'), 'un', 6)).toBe('0.416667');
  const grams = { unit: 'GRAM', content: null, literWeight: '1.03' } as const;
  expect(parseMeasured('100', recipeMeasures(grams), 'ml', 6)).toBe('103');
});

it('mostra cada unidade do jeito que se fala', () => {
  const unit = (unit: Product['unit']) => ({ unit, content: null, literWeight: null });
  expect(formatStock('1', 'DAY')).toBe('1 diária');
  expect(formatStock('1.5', 'DAY')).toBe('1,5 diária');
  expect(formatStock('10', 'MONTH')).toBe('10 meses');
  expect(formatStock('0.5', 'HUNDRED')).toBe('0,5 cento');
  expect(formatStock('12.5', 'KILOMETER')).toBe('12,5 km');
  expect(formatRecipe('0.416667', unit('DOZEN'))).toBe('5 un');
  expect(formatRecipe('0.166667', unit('HOUR'))).toBe('10 min');
  expect(formatRecipe('0.5', unit('KILOMETER'))).toBe('0,5 km');
  expect(formatRecipe('0.01234', unit('SQUARE_METER'))).toBe('123,4 cm²');
  expect(toMeasured('2', 'PAIR')).toEqual({ quantity: '2', measure: 'par' });
});

it('o que se conta sai inteiro, menos a dúzia, o cento e o milheiro', () => {
  const used = (unit: Product['unit']) =>
    consume([{ ...product('item', '10'), unit }], [{ productId: 'item', quantity: '1.5' }])[0]!
      .quantity;
  expect([used('PAIR'), used('BOX'), used('DOZEN'), used('HOUR')]).toEqual([
    '2',
    '2',
    '1.5',
    '1.5',
  ]);
});

it('avisa quando está acabando, acabou ou falta', () => {
  const alert = (change: Partial<Product>) => {
    const item = { ...product('farinha', '1'), ...change };
    const found = stockAlert(item);
    return found && alertText(found, item);
  };
  expect(alert({})).toBeNull();
  expect(alert({ stock: null, minStock: '2' })).toBeNull();
  expect(alert({ minStock: '1' })).toBe('Está acabando: 1 kg');
  expect(alert({ stock: '0' })).toBe('Acabou');
  expect(alert({ stock: '-0.5' })).toBe('Falta: 0,5 kg');
  expect(alert({ stock: '-1', archived: true })).toBeNull();
  // Feito na hora: zerado é o normal.
  const recipe = { yield: '1', items: [] };
  expect(alert({ stock: '0', recipe })).toBeNull();
  expect(alert({ stock: '0', recipe, minStock: '1' })).toBe('Acabou');
});
