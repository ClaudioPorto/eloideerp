import { describe, expect, it } from 'vitest';
import {
  bestOffer,
  extraPrice,
  formatOrdered,
  isUnder,
  isWholePackages,
  itemsTotal,
  type Offer,
  orderText,
  rankOffers,
  replenish,
  toBuy,
  toOrdered,
  unitPrice,
  winner,
  withActiveOffers,
  withFreight,
} from './purchases';
import type { Contact, Product } from './session';

const product = (id: string, change: Partial<Product> = {}): Product => ({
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
  recipe: null,
  minStock: null,
  stock: '1',
  onOrder: '0',
  forecast: null,
  createdAt: '2026-12-26T12:00:00.000Z',
  supplier: null,
  suppliers: [],
  archived: false,
  ...change,
});

const suggested = (...args: Parameters<typeof replenish>) =>
  replenish(...args).orders.map(({ supplier, items }) => [
    supplier?.name ?? null,
    items.map(({ product, quantity }) => [product.id, quantity]),
  ]);

describe('pedidos sugeridos', () => {
  it('separa por fornecedor e volta ao dobro do aviso', () => {
    const zeta = { id: 'z', name: 'Zeta' };
    const atacado = { id: 'a', name: 'Atacado' };
    expect(
      suggested([
        product('sal', { stock: '0' }),
        product('farinha', { stock: '0.5', minStock: '2', supplier: zeta }),
        product('leite', { stock: '-1.25', supplier: atacado }),
        product('açúcar', { stock: '1', minStock: '1', supplier: zeta }),
        product('óleo', { stock: '3', minStock: '2', supplier: zeta }),
      ]),
    ).toEqual([
      ['Atacado', [['leite', '1.25']]],
      [
        'Zeta',
        [
          ['farinha', '3.5'],
          ['açúcar', '1'],
        ],
      ],
      [null, [['sal', null]]],
    ]);
  });

  it('desconta o que está a caminho', () => {
    const low = { stock: '-1', minStock: '2' };
    expect(suggested([product('farinha', { ...low, onOrder: '1' })])).toEqual([
      [null, [['farinha', '4']]],
    ]);
    expect(suggested([product('farinha', { ...low, onOrder: '4' })])).toEqual([]);
    expect(suggested([product('sal', { stock: '-1', onOrder: '1' })])).toEqual([]);
  });

  it('arredonda para cima, e o que é contado vem inteiro', () => {
    expect(suggested([product('sal', { stock: '-0.001667' })])).toEqual([
      [null, [['sal', '0.002']]],
    ]);
    expect(suggested([product('ovo', { stock: '-2.5', unit: 'UNIT' })])).toEqual([
      [null, [['ovo', '3']]],
    ]);
  });

  it('ignora o que se faz, o que não é controlado e o arquivado', () => {
    const recipe = { yield: '1', items: [{ productId: 'água', quantity: '1' }] };
    expect(
      suggested([
        product('bolo', { stock: '-1', recipe }),
        product('água', { stock: null, minStock: '1' }),
        product('fermento', { stock: '-1', archived: true }),
      ]),
    ).toEqual([]);
  });

  it('inclui o que um pedido ou uma produção vai gastar', () => {
    const cake = product('bolo', {
      stock: '1',
      recipe: { yield: '1', items: [{ productId: 'farinha', quantity: '0.5' }] },
    });
    const products = [cake, product('farinha')];
    expect(suggested(products)).toEqual([]);
    expect(suggested(products, [{ productId: 'bolo', quantity: '5' }])).toEqual([
      [null, [['farinha', '1']]],
    ]);
  });
});

const forecast = (reorderAt: string, ideal: string): Product['forecast'] => ({
  ...{
    daily: '1',
    historyDays: 60,
    isInitial: false,
    deliveryDays: 3,
    quality: null,
    coverDays: 10,
  },
  ...{ reorderAt, ideal },
});

describe('reposição pela previsão', () => {
  const made = (...args: Parameters<typeof replenish>) =>
    replenish(...args).productions.map(({ product, quantity }) => [product.id, quantity]);
  const recipe = (...items: [string, string][]) => ({
    yield: '1',
    items: items.map(([productId, quantity]) => ({ productId, quantity })),
  });

  it('repõe até o ideal; o valor escolhido muda quando, não quanto a mais', () => {
    const of = (change: Partial<Product>) =>
      suggested([product('farinha', { forecast: forecast('6', '20'), ...change })]);
    expect(of({ stock: '7' })).toEqual([]);
    expect(of({ stock: '6' })).toEqual([[null, [['farinha', '14']]]]);
    expect(of({ stock: '6', minStock: '2' })).toEqual([]);
    expect(of({ stock: '2', minStock: '2' })).toEqual([[null, [['farinha', '14']]]]);
    expect(of({ stock: '0', minStock: '0' })).toEqual([[null, [['farinha', '14']]]]);
  });

  it('sugere produzir, e a produção entra no que comprar', () => {
    const products = [
      product('farinha', { stock: '5', forecast: forecast('2', '8') }),
      product('bolo', {
        ...{ stock: '1', unit: 'UNIT', forecast: forecast('2', '10') },
        recipe: recipe(['farinha', '0.5'], ['recheio', '0.2']),
      }),
      product('recheio', { stock: '1', recipe: recipe(['leite', '2']) }),
      product('leite', { stock: '1' }),
    ];
    // Bolo: 9. Recheio: usa 1,8 e tem 1, então 0,8. Leite: usa 1,6 e tem 1.
    expect(made(products)).toEqual([
      ['bolo', '9'],
      ['recheio', '0.8'],
    ]);
    // Sobra 0,5 kg de farinha, que volta a 8.
    expect(suggested(products)).toEqual([
      [
        null,
        [
          ['farinha', '7.5'],
          ['leite', '0.6'],
        ],
      ],
    ]);
  });

  it('o que é feito na hora só gasta os insumos', () => {
    const products = [
      product('festa', {
        ...{ kind: 'SERVICE', unit: 'UNIT', stock: null },
        recipe: recipe(['bolo', '1']),
      }),
      product('bolo', { stock: '0', recipe: recipe(['farinha', '1']) }),
      product('farinha', { stock: '1' }),
    ];
    expect(made(products)).toEqual([]);
    expect(made(products, [{ productId: 'festa', quantity: '1.5' }])).toEqual([['bolo', '1.5']]);
    expect(suggested(products, [{ productId: 'festa', quantity: '1.5' }])).toEqual([
      [null, [['farinha', '0.5']]],
    ]);
  });

  it('sem saber quanto costuma ter, a pessoa decide', () => {
    const cake = { stock: '0', minStock: '0', recipe: recipe(['farinha', '1']) };
    expect(made([product('bolo', cake)])).toEqual([['bolo', null]]);
  });
});

const box: Offer = {
  id: 'm',
  name: 'Mercado 1',
  package: { name: 'caixa', quantity: '12' },
  price: '72.00',
  minQuantity: '2',
  deliveryDays: 3,
  quality: null,
};
const loose: Offer = { ...box, id: 'n', package: null, price: '6.50', minQuantity: null };

describe('embalagem do fornecedor', () => {
  it('sobe até fechar as embalagens e o mínimo', () => {
    expect(toBuy('25', 'UNIT', box)).toBe('36');
    expect(toBuy('5', 'UNIT', box)).toBe('24');
    expect(toBuy('5', 'UNIT', loose)).toBe('5');
    expect(toBuy('5', 'UNIT', { ...loose, minQuantity: '10' })).toBe('10');
    expect(toBuy('1.2', 'KILOGRAM', undefined)).toBe('1.2');
  });

  it('sugere na embalagem do fornecedor principal', () => {
    const [order] = replenish([
      product('lata', {
        ...{ unit: 'UNIT', stock: '1', minStock: '15' },
        ...{ supplier: { id: 'm', name: 'Mercado 1' }, suppliers: [box, loose] },
      }),
    ]).orders;
    expect(order!.items).toMatchObject([{ quantity: '36', offer: { id: 'm' } }]);
  });

  it('mostra e lê em caixas', () => {
    expect(formatOrdered('24', 'UNIT', box.package)).toBe('2 × caixa (12 un cada)');
    expect(formatOrdered('12', 'UNIT', box.package)).toBe('1 × caixa (12 un)');
    expect(formatOrdered('24', 'UNIT', null)).toBe('24 un');
    expect(toOrdered('24', 'UNIT', box.package)).toEqual({
      quantity: '2',
      measure: 'caixa (12 un)',
    });
    expect(toOrdered('13', 'UNIT', box.package)).toEqual({ quantity: '13', measure: 'un' });
    expect(isWholePackages('13', box.package!)).toBe(false);
  });

  it('soma o pedido e compara os preços por unidade', () => {
    const items = [
      { ...box, quantity: '24' },
      { ...loose, quantity: '3' },
    ];
    expect(itemsTotal(items)).toBe('163.50');
    expect(itemsTotal([...items, { ...loose, price: null, quantity: '1' }])).toBeNull();
    expect(withFreight('163.50', '15')).toBe('178.50');
    expect(isUnder('163.50', '163.51')).toBe(true);
    expect(isUnder('163.50', null)).toBe(false);
    expect(unitPrice(box)).toBe('6.00');
    expect(winner([loose, box], 'PRICE')).toBe(box);
    expect(winner([box], 'PRICE')).toBeNull();
  });
});

describe('preço ou qualidade', () => {
  const station = (id: string, price: string | null, quality: number | null): Offer => ({
    ...{ id, name: id, package: null, minQuantity: null, deliveryDays: null, quality: null },
    ...{ price, quality },
  });
  const first = station('Posto 1', '6.49', 5);
  const second = station('Posto 2', '6.26', 4);
  const third = station('Posto 3', '6.19', 2);
  const unknown = station('Posto 4', null, null);
  const names = (offers: Offer[]) => offers.map(({ name }) => name);

  it('ordena pelo que pesa mais, com quem não tem preço ou nota por último', () => {
    const offers = [unknown, first, second, third];
    expect(names(rankOffers(offers, 'PRICE'))).toEqual([
      ...['Posto 3', 'Posto 2', 'Posto 1', 'Posto 4'],
    ]);
    expect(names(rankOffers(offers, 'QUALITY'))).toEqual([
      ...['Posto 1', 'Posto 2', 'Posto 3', 'Posto 4'],
    ]);
  });

  it('desempata pelo outro critério', () => {
    const better = station('Posto 5', '6.19', 3);
    expect(bestOffer([third, better], 'PRICE')).toBe(better);
    const cheaper = station('Posto 6', '6.40', 5);
    expect(bestOffer([first, cheaper], 'QUALITY')).toBe(cheaper);
  });

  it('não escolhe quando ninguém tem preço ou nota', () => {
    expect(bestOffer([unknown], 'PRICE')).toBeNull();
    expect(bestOffer([{ ...first, quality: null }], 'QUALITY')).toBeNull();
    expect(winner([first, unknown], 'QUALITY')).toBeNull();
  });

  it('diz quanto custa a mais por unidade', () => {
    expect(extraPrice(first, third)).toBe('0.30');
    expect(extraPrice(third, first)).toBeNull();
    expect(extraPrice(unknown, first)).toBeNull();
    expect(extraPrice(loose, box)).toBe('0.50');
  });

  it('manda cada item para o melhor, e fica com o principal se não dá para comparar', () => {
    const gas = product('gasolina', {
      ...{ unit: 'LITER', stock: '-5', supplier: { id: 'Posto 2', name: 'Posto 2' } },
      suppliers: [first, second, third],
    });
    const salt = product('sal', { stock: '-1', supplier: { id: 'z', name: 'Zeta' } });
    expect(names(replenish([gas, salt]).orders.map(({ supplier }) => supplier as Offer))).toEqual([
      ...['Posto 2', 'Zeta'],
    ]);
    const [cheap, main] = replenish([gas, salt], [], 'PRICE').orders;
    expect(cheap).toMatchObject({ supplier: { id: 'Posto 3' }, items: [{ offer: third }] });
    expect(main!.supplier).toEqual({ id: 'z', name: 'Zeta' });
    expect(replenish([gas], [], 'QUALITY').orders[0]!.supplier!.id).toBe('Posto 1');
  });

  it('deixa de fora quem foi arquivado, menos se só há ele', () => {
    const contacts = [
      { id: 'Posto 1', archived: false },
      { id: 'Posto 3', archived: true },
    ] as Contact[];
    const [both, alone] = withActiveOffers(
      [product('gasolina', { suppliers: [first, third] }), product('gás', { suppliers: [third] })],
      contacts,
    );
    expect(both!.suppliers).toEqual([first]);
    expect(alone!.suppliers).toEqual([third]);
  });
});

it('escreve o pedido para mandar por mensagem', () => {
  const text = orderText(
    {
      id: '1',
      number: 7,
      status: 'OPEN',
      supplier: null,
      notes: 'Entregar de manhã.',
      freight: '20.00',
      items: [
        {
          productId: 'a',
          name: 'Farinha',
          unit: 'KILOGRAM',
          quantity: '50',
          package: { name: 'saco', quantity: '25' },
          price: '90.00',
          receivedQuantity: null,
        },
        {
          productId: 'b',
          name: 'Sal',
          unit: 'KILOGRAM',
          quantity: '0.5',
          package: null,
          price: null,
          receivedQuantity: null,
        },
      ],
      expense: null,
      createdAt: '2026-12-27T01:00:00.000Z',
      receivedAt: null,
      invoice: null,
    },
    'Doces da Ana',
  );
  expect(text).toBe(
    'Pedido de compra 7 de Doces da Ana\nData: 26/12/2026\n\n- Farinha: 2 × saco (25 kg cada)\n- Sal: 0,5 kg\n\nEntregar de manhã.',
  );
});
