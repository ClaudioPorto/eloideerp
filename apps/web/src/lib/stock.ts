import { parseQuantity } from './quote';
import type { Product, PurchaseOrder } from './session';
import { isMass, isWhole, type Unit, UNITS } from './units';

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

/**
 * O estoque aparece sempre na unidade do cadastro, com até três casas: "0,25 L". Só o que não cabe
 * nelas passa para a medida menor.
 */
export const formatStock = (quantity: string, unit: Unit) =>
  toText(readable(quantity, unit, (parts) => parts < 500n));

/** Na receita, menos de um quilo aparece em gramas: "250 g". */
const formatSmall = (quantity: string, unit: Unit) => toText(readableSmall(quantity, unit));

const readableSmall = (quantity: string, unit: Unit) =>
  readable(
    quantity,
    unit,
    (parts) => parts < ONE && (!!UNITS[unit].prefersSmall || parts % 1000n !== 0n),
  );

interface Readable {
  /** Com até três casas. */
  number: string;
  unit: Unit;
}

/** Usa a medida menor, se houver, quando `isSmall` diz que a quantidade é pequena. */
function readable(quantity: string, unit: Unit, isSmall: (parts: bigint) => boolean): Readable {
  const parts = toParts(quantity);
  const next = UNITS[unit].also[0];
  const goesDown =
    parts !== 0n &&
    next !== undefined &&
    UNITS[next].size < UNITS[unit].size &&
    isSmall(parts < 0n ? -parts : parts);
  const shown = goesDown ? next : unit;
  const value = fromParts((parts * UNITS[unit].size) / UNITS[shown].size);
  return { number: NUMBER.format(value as `${number}`), unit: shown };
}

/** "2 kg", "1 diária" ou "2 diárias". */
function toText({ number, unit }: Readable): string {
  const { label, labels = label } = UNITS[unit];
  return `${number} ${/^-?[01](,|$)/.test(number) ? label : labels}`;
}

/** Uma medida em que a pessoa pode digitar. */
export interface Measure {
  label: string;
  /** Quanto uma dela vale na unidade do cadastro, em fração: 1 g é [1, 1000] de quilo. */
  worth: [bigint, bigint];
}

const worthIn = (measure: Unit, unit: Unit): [bigint, bigint] => {
  const [times, by] = [UNITS[measure].size, UNITS[unit].size];
  return times > by ? [times / by, 1n] : [1n, by / times];
};

export const measuresOf = (unit: Unit): Measure[] =>
  [unit, ...UNITS[unit].also].map((measure) => ({
    label: UNITS[measure].label,
    worth: worthIn(measure, unit),
  }));

type Measurable = Pick<Product, 'unit' | 'content' | 'literWeight'>;

/** Na receita, "150 ml" de uma lata de 300 ml é meia unidade; no que se pesa, vale o peso do litro. */
export function recipeMeasures({ unit, content, literWeight }: Measurable): Measure[] {
  if (isWhole(unit) && content) {
    const each = toParts(content.quantity);
    const inside = measuresOf(content.unit).map(({ label, worth: [times, by] }): Measure => ({
      label,
      worth: [ONE * times, each * by],
    }));
    return [...measuresOf(unit), ...inside.reverse()];
  }
  if (!isMass(unit)) return measuresOf(unit);
  const weight = toParts(literWeight ?? '1');
  const [kilo, by] = worthIn('KILOGRAM', unit);
  const volume = measuresOf('LITER').map(({ label, worth }): Measure => ({
    label,
    worth: [weight * kilo * worth[0], ONE * by * worth[1]],
  }));
  return [...measuresOf(unit), ...volume];
}

export type Package = NonNullable<PurchaseOrder['items'][number]['package']>;

/** "caixa (12 un)", para digitar quantas caixas. */
export const packageMeasure = ({ name, quantity }: Package, unit: Unit): Measure => ({
  label: `${name} (${formatStock(quantity, unit)})`,
  worth: [toParts(quantity), ONE],
});

/** O que chega pode vir na embalagem de um dos fornecedores. */
export function entryMeasures(product: Product): Measure[] {
  const packages = product.suppliers.flatMap(({ package: pack }) =>
    pack ? [packageMeasure(pack, product.unit)] : [],
  );
  const measures = isMass(product.unit) ? recipeMeasures(product) : measuresOf(product.unit);
  return [...new Map([...measures, ...packages].map((item) => [item.label, item])).values()];
}

/**
 * Lê uma quantidade digitada em uma medida, como "250" em gramas, e devolve na unidade do cadastro:
 * "0.25". `null` quando não entende ou quando é menos do que cabe em `decimals` casas: três no
 * estoque e seis na receita, que é o que a API guarda.
 */
export function parseMeasured(
  typed: string,
  measures: Measure[],
  label: string,
  decimals: 3 | 6 = 3,
): string | null {
  const quantity = parseQuantity(typed);
  const [times, by] = (measures.find((measure) => measure.label === label) ?? measures[0]!).worth;
  if (quantity === null) return null;
  const parts = toParts(quantity);
  const step = 10n ** BigInt(6 - decimals);
  // Em escala decimal, como g e kg, tem de caber; o que é convertido, como minuto e hora, se arredonda.
  if (times === 1n && 1_000_000_000n % by === 0n && parts % (by * step) !== 0n) return null;
  const result = divideToEven(parts * times, by * step) * step;
  return result === 0n && parts !== 0n ? null : fromParts(result);
}

/** Divisão que arredonda, com o meio indo para o par, como na API. */
export function divideToEven(value: bigint, by: bigint): bigint {
  const whole = value / by;
  const rest = (value % by) * 2n;
  return rest > by || (rest === by && whole % 2n === 1n) ? whole + 1n : whole;
}

/**
 * Quanto entra no estoque com uma embalagem: "12" latas ou, no que é medido, "12" de "395 g" cada.
 * `null` quando não dá para entender. Meia unidade não existe: outro tamanho é outro produto.
 */
export function packageSize(
  count: string,
  size: { quantity: string; measure: string } | null,
  product: Measurable,
): string | null {
  const units = parseQuantity(count);
  const each = size ? parseMeasured(size.quantity, recipeMeasures(product), size.measure, 6) : '1';
  if (units === null || each === null) return null;
  if (!size && toParts(units) % ONE !== 0n) return null;
  const parts = divideToEven(toParts(units) * toParts(each), ONE * 1000n) * 1000n;
  return parts > 0n ? fromParts(parts) : null;
}

/** Número e medida para mostrar em um campo: "1.5" litro é "1,5" em "L". */
export const toMeasured = (quantity: string, unit: Unit) =>
  toField(readable(quantity, unit, (parts) => parts < 500n));

/** O mesmo, na medida mais fácil de ler: "0.3" litro é "300" em "ml". */
export const toSmallMeasured = (quantity: string, unit: Unit) =>
  toField(readableSmall(quantity, unit));

const toField = ({ number, unit }: Readable) => ({
  quantity: number.replaceAll('.', ''),
  measure: UNITS[unit].label,
});

/** Quanto a receita leva, na medida mais fácil de ler: meia lata de 300 ml aparece como 150 ml. */
export function toRecipeMeasured(quantity: string, { unit, content }: Measurable) {
  const parts = toParts(quantity);
  if (!isWhole(unit) || !content || parts % ONE === 0n) return toSmallMeasured(quantity, unit);
  return toSmallMeasured(insideOf(quantity, content), content.unit);
}

/** Quanto há em uma parte da unidade, sem o arredondamento da receita: um terço de 300 ml são 100 ml. */
function insideOf(quantity: string, content: NonNullable<Product['content']>): string {
  const inside = divideToEven(toParts(quantity) * toParts(content.quantity), ONE);
  return fromParts(divideToEven(inside, 10n) * 10n);
}

export function formatRecipe(quantity: string, product: Measurable): string {
  const { unit, content } = product;
  if (!isWhole(unit) || !content || toParts(quantity) % ONE === 0n) {
    return formatSmall(quantity, unit);
  }
  return formatSmall(insideOf(quantity, content), content.unit);
}

/** Quantidade zero, que só a contagem aceita. */
export const isZero = (quantity: string) => toParts(quantity) === 0n;

export interface Need {
  productId: string;
  quantity: string;
}

export interface Part {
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

export function needs(recipe: Recipe, quantity: bigint): Part[] {
  const makes = toParts(recipe.yield);
  return recipe.items
    .map((item) => ({
      productId: item.productId,
      parts: divideToEven(toParts(item.quantity) * quantity, makes),
    }))
    .filter(({ parts }) => parts > 0n);
}

/** A sobra da quarta casa em diante vem de arredondar a receita e não abre outra unidade. */
export const wholeUnits = (parts: bigint): bigint =>
  (((parts + 500n) / 1000n + 999n) / 1000n) * ONE;

/**
 * O mesmo plano da API: usa o que está pronto e, no que faltar, segue a receita. O que conta em
 * unidades sai inteiro, pelo total: duas receitas de meia lata gastam uma lata. Um serviço não: meia
 * hora é meia hora.
 */
function plan(products: ReadonlyMap<string, Product>, demands: Part[]): Map<string, bigint> {
  const used = new Map<string, bigint>();
  const asked = new Map<string, bigint>();
  const take = ({ productId, parts: wanted }: Part) => {
    const product = products.get(productId);
    if (!product) return;
    const before = asked.get(productId) ?? 0n;
    const total = before + wanted;
    asked.set(productId, total);
    const whole = isWhole(product.unit) && product.kind !== 'SERVICE';
    const parts = whole ? wholeUnits(total) - wholeUnits(before) : wanted;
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

/** Quem leva este item na ficha técnica. Se há alguém, ele é um insumo. */
export const usersOf = (products: Product[], id: string): Product[] =>
  products.filter(
    ({ recipe, archived }) => !archived && recipe?.items.some(({ productId }) => productId === id),
  );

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

export interface Levels {
  /** Repor ao chegar aqui. */
  reorderAt: bigint;
  /** Até quanto repor. */
  ideal: bigint;
}

/**
 * Quando repor e até quanto. Vale o que a pessoa escolheu e, se ela não escolheu, o calculado. Sem
 * previsão, repõe até o dobro do escolhido. `null` sem nenhum dos dois.
 */
export function levelsOf({ minStock, forecast }: Product): Levels | null {
  const chosen = minStock ?? forecast?.reorderAt;
  if (chosen === undefined) return null;
  const reorderAt = toParts(chosen);
  const refill = forecast ? toParts(forecast.ideal) - toParts(forecast.reorderAt) : reorderAt;
  return { reorderAt, ideal: reorderAt + refill };
}

/**
 * Aviso do estoque de um produto. O que tem receita pode ser feito na hora de vender, então zerado
 * só avisa se há quando repor.
 */
export function stockAlert(product: Product): StockAlert | null {
  const { stock, recipe, archived } = product;
  if (stock === null || archived) return null;
  const parts = toParts(stock);
  const levels = levelsOf(product);
  if (parts < 0n) return 'MISSING';
  if (parts === 0n && (!recipe || levels)) return 'EMPTY';
  return levels && parts <= levels.reorderAt ? 'LOW' : null;
}

/** "Faltam 2 kg", "Acabou" ou "Está acabando: 500 g". */
export function alertText(alert: StockAlert, { stock, unit }: Product): string {
  if (alert === 'EMPTY') return 'Acabou';
  const quantity = formatStock((stock ?? '0').replace('-', ''), unit);
  return alert === 'MISSING' ? `Falta: ${quantity}` : `Está acabando: ${quantity}`;
}

/** ", 5 kg a caminho" se há pedido ao fornecedor. */
export const onWay = ({ onOrder, unit }: Product) =>
  isZero(onOrder) ? '' : `, ${formatStock(onOrder, unit)} a caminho`;
