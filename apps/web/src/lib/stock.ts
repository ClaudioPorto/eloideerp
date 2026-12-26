import { parseQuantity } from './quote';
import type { Product } from './session';

type Unit = Product['unit'];

interface Measure {
  /** Como aparece ao lado do número. */
  label: string;
  /** Quantas partes da unidade do produto cabem em uma dela: 1 kg tem 1000 g. */
  perUnit: number;
}

/** Unidades do cadastro e as medidas em que a pessoa pode digitar. A primeira é a do cadastro. */
export const UNITS: Record<Unit, { name: string; measures: [Measure, ...Measure[]] }> = {
  UNIT: { name: 'Unidade', measures: [{ label: 'un', perUnit: 1 }] },
  KILOGRAM: {
    name: 'Quilo (kg)',
    measures: [
      { label: 'kg', perUnit: 1 },
      { label: 'g', perUnit: 1000 },
    ],
  },
  LITER: {
    name: 'Litro (L)',
    measures: [
      { label: 'L', perUnit: 1 },
      { label: 'ml', perUnit: 1000 },
    ],
  },
  METER: {
    name: 'Metro (m)',
    measures: [
      { label: 'm', perUnit: 1 },
      { label: 'cm', perUnit: 100 },
    ],
  },
};

/** Os cálculos usam seis casas, como os movimentos gravados pela API. */
const ONE = 1_000_000n;

/** Inteiro com seis casas. */
export function toParts(value: string): bigint {
  const [whole = '', fraction = ''] = value.replace('-', '').split('.');
  const parts = BigInt(whole + fraction.padEnd(6, '0'));
  return value.startsWith('-') ? -parts : parts;
}

export function fromParts(parts: bigint): string {
  const digits = (parts < 0n ? -parts : parts).toString().padStart(7, '0');
  const text = `${digits.slice(0, -6)}.${digits.slice(-6)}`.replace(/\.?0+$/, '');
  return parts < 0n ? `-${text}` : text;
}

const NUMBER = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });

/** "0.25" de um produto por quilo vira "250 g". */
export function formatStock(quantity: string, unit: Unit): string {
  const { measures } = UNITS[unit];
  const parts = toParts(quantity);
  const small = parts !== 0n && parts > -ONE && parts < ONE;
  const measure = (small && measures[1]) || measures[0];
  const value = fromParts(parts * BigInt(measure.perUnit));
  return `${NUMBER.format(value as `${number}`)} ${measure.label}`;
}

/**
 * Lê uma quantidade digitada em uma medida, como "250" em gramas, e devolve na unidade do cadastro:
 * "0.25". `null` quando não entende ou quando passa das três casas que a API guarda.
 */
export function parseMeasured(typed: string, unit: Unit, label: string): string | null {
  const quantity = parseQuantity(typed);
  const { measures } = UNITS[unit];
  const { perUnit } = measures.find((measure) => measure.label === label) ?? measures[0];
  if (quantity === null) return null;
  const parts = toParts(quantity);
  const smallest = BigInt(perUnit) * 1000n;
  return parts % smallest === 0n ? fromParts(parts / BigInt(perUnit)) : null;
}

/** Medida e número para mostrar "0.25" kg em um campo: 250 em "g". */
export function toMeasured(quantity: string, unit: Unit): { quantity: string; measure: string } {
  const [number, measure] = formatStock(quantity, unit).split(' ');
  return { quantity: number!.replaceAll('.', ''), measure: measure! };
}

/** Quantidade zero, que só a contagem aceita. */
export const isZero = (quantity: string) => toParts(quantity) === 0n;

export interface Need {
  productId: string;
  quantity: string;
}

interface Part {
  productId: string;
  parts: bigint;
}

type Recipe = NonNullable<Product['recipe']>;

/** O que a receita pede para fazer `quantity`. Na sexta casa, o meio vai para o par, como na API. */
export const recipeNeeds = (recipe: Recipe, quantity: string): Need[] =>
  needs(recipe, toParts(quantity)).map(({ productId, parts }) => ({
    productId,
    quantity: fromParts(parts),
  }));

function needs(recipe: Recipe, quantity: bigint): Part[] {
  const makes = toParts(recipe.yield);
  return recipe.items
    .map((item) => {
      const product = toParts(item.quantity) * quantity;
      const parts = product / makes;
      const rest = (product % makes) * 2n;
      const up = rest > makes || (rest === makes && parts % 2n === 1n);
      return { productId: item.productId, parts: up ? parts + 1n : parts };
    })
    .filter(({ parts }) => parts > 0n);
}

/** O mesmo plano da API: usa o que está pronto e, no que faltar, segue a receita. */
function plan(products: ReadonlyMap<string, Product>, demands: Part[]): Map<string, bigint> {
  const used = new Map<string, bigint>();
  const take = ({ productId, parts }: Part) => {
    const product = products.get(productId);
    if (!product) return;
    const already = used.get(productId) ?? 0n;
    const left = toParts(product.stock ?? '0') - already;
    const ready = left > 0n ? left : 0n;
    const taken = product.recipe && ready < parts ? ready : parts;
    if (product.stock !== null && taken > 0n) used.set(productId, already + taken);
    if (product.recipe) needs(product.recipe, parts - taken).forEach(take);
  };
  demands.forEach(take);
  return used;
}

const byId = (products: Product[]) => new Map(products.map((product) => [product.id, product]));

const toPart = ({ productId, quantity }: Need): Part => ({ productId, parts: toParts(quantity) });

/** Quanto sai do estoque de cada produto. Quem não é controlado fica de fora. */
export const consume = (products: Product[], demands: Need[]): Need[] =>
  [...plan(byId(products), demands.map(toPart))].map(([productId, parts]) => ({
    productId,
    quantity: fromParts(parts),
  }));

export interface Shortage {
  product: Product;
  missing: string;
}

/** O que falta no estoque para atender `demands`, já contando o que faltava antes. */
export function shortages(products: Product[], demands: Need[]): Shortage[] {
  const all = byId(products);
  return [...plan(all, demands.map(toPart))].flatMap(([id, parts]) => {
    const product = all.get(id)!;
    const missing = parts - toParts(product.stock!);
    return missing > 0n ? [{ product, missing: fromParts(missing) }] : [];
  });
}

/**
 * Quanto dá para fazer com o que há no estoque, com três casas. `null` se nada do que a receita usa
 * é controlado, e então não há como saber.
 */
export function canMake(products: Product[], recipe: Recipe): string | null {
  const all = byId(products);
  const fits = (thousandths: bigint) =>
    [...plan(all, needs(recipe, thousandths * 1000n))].every(
      ([id, parts]) => parts <= toParts(all.get(id)!.stock!),
    );
  let low = 0n;
  let high = 999_999_999n;
  if (fits(high)) return null;
  while (high - low > 1n) {
    const middle = (low + high) / 2n;
    if (fits(middle)) low = middle;
    else high = middle;
  }
  return fromParts(low * 1000n);
}

export type StockAlert = 'MISSING' | 'EMPTY' | 'LOW';

/**
 * Aviso do estoque de um produto. O que tem receita pode ser feito na hora de vender, então zerado
 * só avisa se a pessoa pediu aviso.
 */
export function stockAlert({ stock, minStock, recipe, archived }: Product): StockAlert | null {
  if (stock === null || archived) return null;
  const parts = toParts(stock);
  if (parts < 0n) return 'MISSING';
  if (parts === 0n && (!recipe || minStock !== null)) return 'EMPTY';
  return minStock !== null && parts <= toParts(minStock) ? 'LOW' : null;
}

/** "Faltam 2 kg", "Acabou" ou "Está acabando: 500 g". */
export function alertText(alert: StockAlert, { stock, unit }: Product): string {
  if (alert === 'EMPTY') return 'Acabou';
  const quantity = formatStock((stock ?? '0').replace('-', ''), unit);
  return alert === 'MISSING' ? `Falta: ${quantity}` : `Está acabando: ${quantity}`;
}
