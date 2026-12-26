import { formatDate } from './dates';
import { formatReais, parseReais, toAmount } from './money';
import type { Quote } from './session';

/** Lê uma quantidade digitada, como "1,5", e devolve "1.5". `null` quando não entende. */
export function parseQuantity(typed: string): string | null {
  const text = typed.trim();
  return /^\d{1,6}(,\d{1,3})?$/.test(text) ? text.replace(',', '.') : null;
}

const QUANTITY = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3, useGrouping: false });

/** "1.5" vira "1,5". */
export const formatQuantity = (quantity: string): string =>
  QUANTITY.format(quantity as `${number}`);

/** Preço para voltar ao campo: "1234.50" vira "1234,50". */
export const typedAmount = (amount: string): string => amount.replace('.', ',');

/** Número inteiro com `decimals` casas: "1.5" com três casas vira 1500n. */
function units(value: string, decimals: number): bigint {
  const [whole = '', fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(decimals, '0'));
}

/** Quantidade vezes preço, em centavos. Meio centavo vai para o par, como na API. */
function lineCents(quantity: string, unitPrice: string): bigint {
  const product = units(quantity, 3) * units(unitPrice, 2);
  const cents = product / 1000n;
  const rest = product % 1000n;
  return rest > 500n || (rest === 500n && cents % 2n === 1n) ? cents + 1n : cents;
}

export interface DraftItem {
  quantity: string;
  unitPrice: string;
}

/** Total de uma linha ainda digitada, ou `null` enquanto falta algo. Quem grava é a API. */
export function draftLine({ quantity, unitPrice }: DraftItem): string | null {
  const amount = parseQuantity(quantity);
  const price = parseReais(unitPrice);
  if (amount === null || price === null || price.startsWith('-')) return null;
  return toAmount(lineCents(amount, price));
}

/** Soma do que já está preenchido, menos o desconto. */
export function draftTotal(items: DraftItem[], discount: string): string {
  const sum = items.reduce((total, item) => total + units(draftLine(item) ?? '0', 2), 0n);
  const off = parseReais(discount);
  const total = sum - (off === null || off.startsWith('-') ? 0n : units(off, 2));
  return toAmount(total > 0n ? total : 0n);
}

/** Orçamento em texto, para mandar por mensagem. */
export function quoteText(quote: Quote, company: string): string {
  const lines = quote.items.map(
    ({ description, quantity, unitPrice, total }) =>
      `- ${description}: ${formatQuantity(quantity)} x ${formatReais(unitPrice)} = ${formatReais(total)}`,
  );
  return [
    `Orçamento ${quote.number} de ${company}`,
    `Para: ${quote.contact.name}`,
    `Data: ${formatDate(quote.issueDate)}`,
    '',
    ...lines,
    ...(Number(quote.discount) > 0 ? [`Desconto: ${formatReais(quote.discount)}`] : []),
    `Total: ${formatReais(quote.total)}`,
    ...(quote.validUntil ? ['', `Válido até ${formatDate(quote.validUntil)}.`] : []),
    ...(quote.notes ? ['', quote.notes] : []),
  ]
    .join('\n')
    .replaceAll('\u00a0', ' ');
}
