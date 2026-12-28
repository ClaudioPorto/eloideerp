import { toCents, toAmount } from '../money';

/** Valor com ponto, como o XML traz, em centavos. O meio centavo sobe: a nota já vem arredondada. */
export function centsOf(value: string): bigint {
  const [whole = '0', fraction = ''] = value.trim().split('.');
  const thousandths = BigInt((whole || '0') + fraction.padEnd(3, '0').slice(0, 3));
  return (thousandths + 5n) / 10n;
}

/** "1.234,56" ou "1,234.56" vira "1234.56": vale como decimal o último separador. */
export function parsePrinted(text: string): string | null {
  const clean = text.replace(/R\$|\s/g, '');
  if (!/^\d[\d.,]*$/.test(clean)) return null;
  const last = Math.max(clean.lastIndexOf(','), clean.lastIndexOf('.'));
  if (last < 0) return clean;
  const digits = clean.slice(last + 1);
  // "1.234" é mil duzentos e trinta e quatro; "1,234" é um quilo e pouco.
  const thousands = clean[last] === '.' && digits.length === 3;
  const whole = clean.slice(0, last).replace(/[.,]/g, '');
  return thousands ? `${whole}${digits}` : `${whole || '0'}.${digits || '0'}`;
}

/** Valor em reais impresso, sempre com duas casas. */
export function parseAmount(text: string): string | null {
  const clean = text.replace(/R\$|\s/g, '');
  if (!/^(\d{1,3}([.,]?\d{3})*|\d+)[.,]\d{2}$/.test(clean)) return null;
  return toAmount(BigInt(clean.replace(/[.,]/g, '')));
}

/** Tira os zeros à direita e deixa até `decimals` casas. */
export function trimDecimals(value: string, decimals = 4): string {
  const [whole = '0', fraction = ''] = value.split('.');
  const kept = fraction.slice(0, decimals).replace(/0+$/, '');
  const integer = whole.replace(/^0+(?=\d)/, '') || '0';
  return kept ? `${integer}.${kept}` : integer;
}

/** Se quantidade vezes preço dá o total, com a folga de arredondar o preço impresso. */
export function matchesTotal(quantity: string, price: string, total: string): boolean {
  const amount = Number(quantity);
  const expected = amount * Number(price);
  return Math.abs(expected - Number(total)) <= 0.011 + amount * 0.0051;
}

export const isPositive = (amount: string) => toCents(amount) > 0n;

/** "05/01/2025" ou "05/01/25" vira "2025-01-05". `null` se o dia não existe. */
export function parseDate(text: string): string | null {
  const [, day, month, year] = /(\d{2})[/.-](\d{2})[/.-](\d{4}|\d{2})(?!\d)/.exec(text) ?? [];
  if (!day || !month || !year) return null;
  const date = `${year.length === 2 ? '20' : ''}${year}-${month}-${day}`;
  return isDate(date) ? date : null;
}

export function isDate(date: string): boolean {
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date);
}
