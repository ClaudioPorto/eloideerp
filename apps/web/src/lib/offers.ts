import { formatReais } from './money';
import { type Focus, type Offer, unitPrice } from './purchases';
import type { Product } from './session';
import { UNITS } from './units';

/** O que cada nota quer dizer. */
export const QUALITIES: Record<number, string> = {
  5: 'Ótima',
  4: 'Muito boa',
  3: 'Boa',
  2: 'Regular',
  1: 'Ruim',
};

/** Como o foco aparece no endereço das telas. */
export const FOCUS_IN_URL: Record<Focus, string> = { PRICE: 'preco', QUALITY: 'qualidade' };

/** O foco que veio no endereço. Sem ele, vale o fornecedor principal. */
export const readFocus = (value: string | string[] | undefined): Focus | null =>
  value === FOCUS_IN_URL.PRICE ? 'PRICE' : value === FOCUS_IN_URL.QUALITY ? 'QUALITY' : null;

/** "R$ 6,19 por L", ou `null` se o preço não foi informado. */
export function formatUnitPrice(offer: Offer, unit: Product['unit']): string | null {
  const price = unitPrice(offer);
  return price && `${formatReais(price)} por ${UNITS[unit].label}`;
}

export const buyFrom = (product: Product, offer: Offer) =>
  `/vendas/compras/nova?${new URLSearchParams({ fornecedor: offer.id, produto: product.id })}`;
