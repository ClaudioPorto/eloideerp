const REAIS = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** `value` vem da API como texto, "1234.56", e é formatado sem passar por ponto flutuante. */
export const formatReais = (value: string): string => REAIS.format(value as `${number}`);

/**
 * Lê um valor digitado, como "1.234,56" ou "R$ 50", e devolve "1234.56". Devolve `null` quando
 * não entende: "10.50" é recusado, porque o ponto separa milhares.
 */
export function parseReais(typed: string): string | null {
  const text = typed.replace(/\s|R\$/g, '');
  if (!/^-?(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(text)) return null;
  return text.replaceAll('.', '').replace(',', '.');
}

/** A pessoa digita "2400"; a API devolve "2400.00". */
export function withCents(amount: string): string {
  const [whole, fraction = ''] = amount.split('.');
  return `${whole}.${fraction.padEnd(2, '0')}`;
}

/** Centavos exatos de um valor da API. */
export const toCents = (amount: string): bigint => BigInt(amount.replace('.', ''));

/** Volta ao formato da API. */
export function toAmount(cents: bigint): string {
  if (cents < 0n) return `-${toAmount(-cents)}`;
  const digits = cents.toString().padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** Soma valores da API, sem passar por ponto flutuante. */
export const sumAmounts = (amounts: string[]): string =>
  toAmount(amounts.reduce((total, amount) => total + toCents(amount), 0n));

/** `a` menos `b`, com sinal. */
export const subtractAmounts = (a: string, b: string): string => toAmount(toCents(a) - toCents(b));
