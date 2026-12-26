import { formatDate, todayInBrazil } from './dates';
import type { Product, PurchaseOrder } from './session';
import { consume, formatStock, fromParts, type Need, toParts } from './stock';

export interface SuggestedItem {
  product: Product;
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
 * a falta e deixa o dobro do aviso no estoque. O que tem receita se faz, não se compra.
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
    const missing = roundUp(2n * min - left, product.unit);
    const order = orders.get(supplier?.id ?? '') ?? { supplier, items: [] };
    order.items.push({ product, quantity: missing > 0n ? fromParts(missing) : null });
    orders.set(supplier?.id ?? '', order);
  }
  // Quem não tem fornecedor fica por último.
  return [...orders.values()].sort((a, b) =>
    a.supplier && b.supplier
      ? a.supplier.name.localeCompare(b.supplier.name, 'pt-BR')
      : Number(!a.supplier) - Number(!b.supplier),
  );
}

/** Unidades inteiras ou, no que se mede, três casas, que é o que a API guarda. */
function roundUp(parts: bigint, unit: Product['unit']): bigint {
  const step = unit === 'UNIT' ? 1_000_000n : 1000n;
  return parts <= 0n ? 0n : ((parts + step - 1n) / step) * step;
}

/** Pedido em texto, para mandar por mensagem. */
export function orderText({ number, items, notes, createdAt }: PurchaseOrder, company: string) {
  return [
    `Pedido de compra ${number} de ${company}`,
    `Data: ${formatDate(todayInBrazil(new Date(createdAt)))}`,
    '',
    ...items.map(({ name, quantity, unit }) => `- ${name}: ${formatStock(quantity, unit)}`),
    ...(notes ? ['', notes] : []),
  ].join('\n');
}
