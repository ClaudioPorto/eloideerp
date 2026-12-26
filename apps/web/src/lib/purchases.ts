import { formatDate, todayInBrazil } from './dates';
import { toAmount, toCents } from './money';
import type { Product, PurchaseOrder } from './session';
import {
  divideToEven,
  formatStock,
  fromParts,
  isZero,
  levelsOf,
  measuresOf,
  type Need,
  needs,
  type Package,
  packageMeasure,
  toMeasured,
  toParts,
  wholeUnits,
} from './stock';
import { isWhole } from './units';

/** Como um fornecedor vende um produto. */
export type Offer = Product['suppliers'][number];

/** O que um pedido guarda da oferta do dia. */
export type Terms = Pick<Offer, 'package' | 'price'>;

export interface SuggestedItem {
  product: Product;
  /** Como o fornecedor principal vende. */
  offer: Offer | undefined;
  /** `null` quando acabou e não há quanto costuma ter: a pessoa decide. */
  quantity: string | null;
}

export interface SuggestedOrder {
  supplier: Product['supplier'];
  items: SuggestedItem[];
}

export interface SuggestedProduction {
  product: Product;
  /** `null` quando acabou e não há quanto costuma ter: a pessoa decide. */
  quantity: string | null;
}

export interface Replenishment {
  /** Um pedido por fornecedor principal. */
  orders: SuggestedOrder[];
  /** O que se faz, com quem usa outro item antes dele. */
  productions: SuggestedProduction[];
}

/**
 * O que precisa ser comprado e feito: o que falta, acabou ou chegou à hora de repor, já contando o
 * que está a caminho e o que `demands` vai gastar. A quantidade volta ao estoque ideal. O que tem
 * receita se faz, e o que essa produção gasta também entra na conta do que comprar. A compra sobe
 * até fechar as embalagens.
 */
export function replenish(products: Product[], demands: Need[] = []): Replenishment {
  const spent = new Map<string, bigint>();
  const spend = (id: string, parts: bigint) => spent.set(id, (spent.get(id) ?? 0n) + parts);
  for (const { productId, quantity } of demands) spend(productId, toParts(quantity));

  const orders = new Map<string, SuggestedOrder>();
  const productions: SuggestedProduction[] = [];
  for (const product of usersFirst(products)) {
    const { id, kind, unit, stock, onOrder, recipe, archived, supplier } = product;
    const asked = spent.get(id) ?? 0n;
    const used = isWhole(unit) && kind !== 'SERVICE' ? wholeUnits(asked) : asked;
    const left = toParts(stock ?? '0') + toParts(onOrder) - used;
    const refill = refillOf(product, left);
    if (refill === null) continue;
    const offer = recipe ? undefined : offerOf(product, supplier?.id);
    const quantity = refill > 0n ? toBuy(fromParts(refill), unit, offer) : null;
    const isStocked = stock !== null && !archived;
    if (recipe && quantity) {
      const made = isStocked ? toParts(quantity) : refill;
      for (const need of needs(recipe, made)) spend(need.productId, need.parts);
    }
    if (!isStocked) continue;
    if (recipe) {
      productions.push({ product, quantity });
      continue;
    }
    const order = orders.get(supplier?.id ?? '') ?? { supplier, items: [] };
    order.items.push({ product, offer, quantity });
    orders.set(supplier?.id ?? '', order);
  }
  const position = new Map(products.map(({ id }, index) => [id, index]));
  const byList = (a: { product: Product }, b: { product: Product }) =>
    position.get(a.product.id)! - position.get(b.product.id)!;
  orders.forEach(({ items }) => items.sort(byList));
  return {
    productions: productions.sort(byList),
    // Quem não tem fornecedor fica por último.
    orders: [...orders.values()].sort((a, b) =>
      a.supplier && b.supplier
        ? a.supplier.name.localeCompare(b.supplier.name, 'pt-BR')
        : Number(!a.supplier) - Number(!b.supplier),
    ),
  };
}

/**
 * Quanto falta para o ideal, se `left`, o que vai sobrar, pede para repor; senão, `null`. Do que não
 * tem estoque controlado, só o que foi pedido: ele é feito na hora.
 */
function refillOf(product: Product, left: bigint): bigint | null {
  const { stock, archived, recipe, onOrder } = product;
  if (stock === null || archived) return left < 0n ? -left : null;
  const levels = levelsOf(product);
  const { reorderAt, ideal } = levels ?? { reorderAt: 0n, ideal: 0n };
  if (left > reorderAt) return null;
  // Zerado não pede nada se já há um pedido a caminho, ou se é feito na hora de vender.
  const canWait = !isZero(onOrder) || (recipe && !levels);
  if (left === 0n && reorderAt === 0n && canWait) return null;
  return ideal - left;
}

/** Quem usa um item vem antes dele, para o gasto já estar somado na vez dele. */
function usersFirst(products: Product[]): Product[] {
  const byId = new Map(products.map((product) => [product.id, product]));
  const seen = new Set<string>();
  const ordered: Product[] = [];
  const visit = (id: string) => {
    const product = byId.get(id);
    if (!product || seen.has(id)) return;
    seen.add(id);
    product.recipe?.items.forEach(({ productId }) => visit(productId));
    ordered.unshift(product);
  };
  byId.forEach((_, id) => visit(id));
  return ordered;
}

export const offerOf = ({ suppliers }: Product, supplierId: string | undefined) =>
  suppliers.find(({ id }) => id === supplierId);

const ONE = 1_000_000n;

/** O mínimo que o fornecedor vende, na unidade do estoque. */
const minimumOf = ({ package: pack, minQuantity }: Offer): bigint =>
  (toParts(minQuantity ?? '0') * (pack ? toParts(pack.quantity) : ONE)) / ONE;

/**
 * Quanto pedir para ter pelo menos `quantity`: embalagens fechadas, respeitando o mínimo. Sem
 * embalagem, unidades inteiras ou, no que se pesa, três casas, que é o que a API guarda.
 */
export function toBuy(quantity: string, unit: Product['unit'], offer: Offer | undefined): string {
  const step = offer?.package ? toParts(offer.package.quantity) : isWhole(unit) ? ONE : ONE / 1000n;
  const least = offer ? minimumOf(offer) : 0n;
  const wanted = toParts(quantity);
  const parts = wanted > least ? wanted : least;
  return fromParts(((parts + step - 1n) / step) * step);
}

export const isBelowMinimum = (quantity: string, offer: Offer) =>
  toParts(quantity) < minimumOf(offer);

/** Embalagem não se abre: 13 latas não são um pedido de caixas com 12. */
export const isWholePackages = (quantity: string, pack: Package) =>
  toParts(quantity) % toParts(pack.quantity) === 0n;

/** Ao digitar um pedido: primeiro a embalagem do fornecedor e, se ele também vende solto, a unidade. */
export const orderMeasures = (unit: Product['unit'], pack: Package | null | undefined) => [
  ...(pack ? [packageMeasure(pack, unit)] : []),
  ...measuresOf(unit),
];

/** Quantidade para começar o campo: 24 latas de uma caixa com 12 viram "2" caixas. */
export function toOrdered(
  quantity: string,
  unit: Product['unit'],
  pack: Package | null | undefined,
) {
  if (!pack || !isWholePackages(quantity, pack)) return toMeasured(quantity, unit);
  return {
    quantity: fromParts((toParts(quantity) * ONE) / toParts(pack.quantity)).replace('.', ','),
    measure: packageMeasure(pack, unit).label,
  };
}

/** Preço de um item do pedido, ou `null` se o preço não foi cadastrado. */
export function itemTotal(quantity: string, { package: pack, price }: Terms): string | null {
  if (price === null) return null;
  const each = pack ? toParts(pack.quantity) : ONE;
  return toAmount(divideToEven(toCents(price) * toParts(quantity), each));
}

/** Soma dos itens, ou `null` se algum está sem preço. */
export function itemsTotal(items: (Terms & { quantity: string })[]): string | null {
  let cents = 0n;
  for (const item of items) {
    const total = itemTotal(item.quantity, item);
    if (total === null) return null;
    cents += toCents(total);
  }
  return toAmount(cents);
}

/** Total de um pedido sugerido, ou `null` se falta algum preço ou quantidade. */
export const suggestedTotal = (items: SuggestedItem[]): string | null =>
  items.every(({ quantity }) => quantity !== null)
    ? itemsTotal(
        items.map(({ offer, quantity }) => ({
          quantity: quantity!,
          package: offer?.package ?? null,
          price: offer?.price ?? null,
        })),
      )
    : null;

/** Centavos de um valor da API ou digitado, que pode vir sem as duas casas. */
const cents = (amount: string): bigint => {
  const [whole = '', fraction = ''] = amount.split('.');
  return toCents(`${whole}.${fraction.padEnd(2, '0')}`);
};

export const withFreight = (subtotal: string, freight: string | null): string =>
  toAmount(cents(subtotal) + cents(freight ?? '0'));

/** Se o pedido não chega ao valor mínimo do fornecedor. */
export const isUnder = (subtotal: string, minOrder: string | null): boolean =>
  minOrder !== null && cents(subtotal) < cents(minOrder);

export const difference = (more: string, less: string): string =>
  toAmount(cents(more) - cents(less));

/** Quanto sai cada unidade do estoque, para comparar embalagens diferentes. */
export const unitPrice = (terms: Terms): string | null => itemTotal('1', terms);

/** Quem vende mais barato por unidade do estoque, se dois ou mais têm preço. */
export function cheapest(offers: Offer[]): Offer | null {
  const priced = offers.filter(({ price }) => price !== null);
  if (priced.length < 2) return null;
  const size = ({ package: pack }: Offer) => (pack ? toParts(pack.quantity) : ONE);
  return priced.reduce((best, offer) =>
    toCents(offer.price!) * size(best) < toCents(best.price!) * size(offer) ? offer : best,
  );
}

/** "2 × caixa (12 un cada)" ou, sem embalagem, "24 un". */
export function formatOrdered(
  quantity: string,
  unit: Product['unit'],
  pack: Package | null,
): string {
  if (!pack) return formatStock(quantity, unit);
  const count = fromParts(divideToEven(toParts(quantity) * ONE, toParts(pack.quantity)));
  const each = formatStock(pack.quantity, unit);
  return `${formatStock(count, 'UNIT').replace(' un', '')} × ${pack.name} (${each}${count === '1' ? '' : ' cada'})`;
}

/** "em 3 dias". */
export const formatDelivery = (days: number) =>
  days === 0 ? 'no mesmo dia' : days === 1 ? 'em 1 dia' : `em ${days} dias`;

/** Pedido em texto, para mandar por mensagem. */
export function orderText({ number, items, notes, createdAt }: PurchaseOrder, company: string) {
  return [
    `Pedido de compra ${number} de ${company}`,
    `Data: ${formatDate(todayInBrazil(new Date(createdAt)))}`,
    '',
    ...items.map(
      (item) => `- ${item.name}: ${formatOrdered(item.quantity, item.unit, item.package)}`,
    ),
    ...(notes ? ['', notes] : []),
  ].join('\n');
}
