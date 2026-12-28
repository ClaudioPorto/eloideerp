import type { StockMovement } from './session';
import { formatStock } from './stock';
import type { Unit } from './units';

/** Venda, compra ou troca que mexeu no estoque. */
export function originOf({
  quote,
  purchaseOrder,
  purchaseInvoice,
  vehicle,
  quantity,
}: StockMovement) {
  if (purchaseInvoice) {
    const what = quantity.startsWith('-') ? 'Importação desfeita: nota' : 'Chegou na nota';
    return {
      href: `/financeiro/notas/${purchaseInvoice.id}`,
      label: `${what} ${purchaseInvoice.number ?? 'sem número'}`,
    };
  }
  if (vehicle) {
    const what = quantity.startsWith('-') ? 'Posto em' : 'Devolvido: a troca foi desfeita em';
    return { href: `/vendas/veiculos/${vehicle.id}`, label: `${what} ${vehicle.name}` };
  }
  if (quote) return { href: `/vendas/${quote.id}`, label: `Venda do orçamento ${quote.number}` };
  return (
    purchaseOrder && {
      href: `/vendas/compras/${purchaseOrder.id}`,
      label: `Chegou do pedido de compra ${purchaseOrder.number}`,
    }
  );
}

/** O que aconteceu, quando não veio de outra tela. */
export function describeMovement(
  { kind, quantity, counted, production }: StockMovement,
  { id, unit }: { id: string; unit: Unit },
): string {
  if (production) {
    const out = quantity.startsWith('-');
    if (production.productId === id) {
      if (out) return 'Produção desfeita';
      return production.reversed ? 'Produzido (desfeito depois)' : 'Produzido';
    }
    return out
      ? `Usado para fazer ${production.productName}`
      : `Devolvido: ${production.productName} não foi feito`;
  }
  if (kind === 'COUNT') return `Contagem: tinha ${formatStock(counted ?? '0', unit)}`;
  return kind === 'ENTRY' ? 'Chegou' : 'Saiu ou perdeu';
}

/** "+50 un" ou "-12 un". */
export const signedStock = (quantity: string, unit: Unit) =>
  `${quantity.startsWith('-') || quantity === '0' ? '' : '+'}${formatStock(quantity, unit)}`;
