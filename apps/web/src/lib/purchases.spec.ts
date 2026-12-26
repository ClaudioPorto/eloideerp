import { describe, expect, it } from 'vitest';
import { orderText, suggestOrders } from './purchases';
import type { Product } from './session';

const product = (id: string, change: Partial<Product> = {}): Product => ({
  id,
  name: id,
  kind: 'INGREDIENT',
  price: null,
  unit: 'KILOGRAM',
  recipe: null,
  minStock: null,
  stock: '1',
  onOrder: '0',
  supplier: null,
  archived: false,
  ...change,
});

const suggested = (...args: Parameters<typeof suggestOrders>) =>
  suggestOrders(...args).map(({ supplier, items }) => [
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

it('escreve o pedido para mandar por mensagem', () => {
  const text = orderText(
    {
      id: '1',
      number: 7,
      status: 'OPEN',
      supplier: null,
      notes: 'Entregar de manhã.',
      items: [
        {
          productId: 'a',
          name: 'Farinha',
          unit: 'KILOGRAM',
          quantity: '5',
          receivedQuantity: null,
        },
        { productId: 'b', name: 'Sal', unit: 'KILOGRAM', quantity: '0.5', receivedQuantity: null },
      ],
      expense: null,
      createdAt: '2026-12-27T01:00:00.000Z',
      receivedAt: null,
    },
    'Doces da Ana',
  );
  expect(text).toBe(
    'Pedido de compra 7 de Doces da Ana\nData: 26/12/2026\n\n- Farinha: 5 kg\n- Sal: 500 g\n\nEntregar de manhã.',
  );
});
