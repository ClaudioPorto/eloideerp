import { describe, expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import { costingOf, costingToJson, type CostProduct } from './costs.ts';

const decimal = (value: string) => new Prisma.Decimal(value);

interface Data {
  cost?: string;
  supplierCost?: string;
  makes?: string;
  recipe?: Record<string, string>;
}

const product = (id: string, data: Data = {}): CostProduct => ({
  id,
  cost: data.cost ? decimal(data.cost) : null,
  supplierCost: data.supplierCost ? decimal(data.supplierCost) : null,
  recipeYield: data.recipe ? decimal(data.makes ?? '1') : null,
  recipe: Object.entries(data.recipe ?? {}).map(([componentId, quantity]) => ({
    componentId,
    quantity: decimal(quantity),
  })),
});

const costing = (id: string, products: CostProduct[]) =>
  costingToJson(costingOf(products).get(id)!);

const flour = product('farinha', { supplierCost: '6' });
const egg = product('ovo', { cost: '0.50' });

describe('custo', () => {
  it('é o informado ou, sem ele, o do fornecedor principal', () => {
    expect(costing('a', [product('a', { cost: '5', supplierCost: '4' })]).unit).toBe('5');
    expect(costing('a', [product('a', { supplierCost: '4' })]).unit).toBe('4');
    expect(costing('a', [product('a')])).toEqual({ unit: null, items: [] });
  });

  it('com ficha técnica, soma os insumos e divide pelo rendimento', () => {
    const cake = product('bolo', { cost: '99', makes: '2', recipe: { farinha: '0.5', ovo: '4' } });
    expect(costing('bolo', [cake, flour, egg])).toEqual({
      unit: '2.5',
      items: [
        { productId: 'farinha', cost: '1.5' },
        { productId: 'ovo', cost: '1' },
      ],
    });
  });

  it('segue as fichas dentro de outras', () => {
    const cake = product('bolo', { recipe: { ovo: '4' } });
    const party = product('festa', { recipe: { bolo: '3' } });
    expect(costing('festa', [party, cake, egg]).unit).toBe('6');
  });

  it('sem o custo de um insumo, não inventa o total', () => {
    const cake = product('bolo', { recipe: { ovo: '4', sal: '0.1' } });
    expect(costing('bolo', [cake, egg, product('sal')])).toMatchObject({
      unit: null,
      items: [{ cost: '2' }, { cost: null }],
    });
  });
});
