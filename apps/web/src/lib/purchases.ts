import { formatDate, todayInBrazil } from './dates';
import { toAmount, toCents } from './money';
import type { Product, PurchaseOrder } from './session';
import {
  consume,
  divideToEven,
  formatStock,
  fromParts,
  measuresOf,
  type Need,
  type Package,
  packageMeasure,
  toMeasured,
  toParts,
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
  /** `null` quando acabou e a pessoa não disse quanto costuma ter: ela decide. */
  quantity: string | null;
}

export interface SuggestedOrder {
  supplier: Product['supplier'];
  items: SuggestedItem[];
}

/**
 * O que precisa ser comprado, um pedido por fornecedor principal. Entra o que falta, acabou ou
 * chegou ao aviso, já contando o que está a caminho e o que `demands` vai gastar. A quantidade cobre
 * a falta, deixa o dobro do aviso no estoque e sobe até fechar as embalagens. O que tem receita se faz, não se compra.
 */
export function suggestOrders(products: Product[], demands: Need[] = []): SuggestedOrder[] {
  const used = new Map(
    consume(products, demands).map(({ productId, quantity }) => [productId, quantity]),
  );
  const orders = new Map<string, SuggestedOrder>();
  for (const product of products) {
    const { id, stock, onOrder, minStock, recipe, archived, supplier } = product;
    if (stock === null || recipe || archived) continue;
    const left = toParts(stock) + toParts(onOrder) - toParts(used.get(id) ?? '0');
    const min = toParts(minStock ?? '0');
    if (left > min || (left === min && min === 0n && toParts(onOrder) > 0n)) continue;
    const offer = offerOf(product, supplier?.id);
    const missing = 2n * min - left;
    const order = orders.get(supplier?.id ?? '') ?? { supplier, items: [] };
    order.items.push({
      product,
      offer,
      quantity: missing > 0n ? toBuy(fromParts(missing), product.unit, offer) : null,
    });
    orders.set(supplier?.id ?? '', order);
  }
  // Quem não tem fornecedor fica por último.
  return [...orders.values()].sort((a, b) =>
    a.supplier && b.supplier
      ? a.supplier.name.localeCompare(b.supplier.name, 'pt-BR')
      : Number(!a.supplier) - Number(!b.supplier),
  );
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
