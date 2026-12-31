import { divideCents } from './salary';
import { fromParts, toParts } from './stock';

export const PERCENT_MESSAGE =
  'Informe o lucro em % sobre o custo, de 0 a 1000, como 30 ou 12,5, sem o sinal de menos.';

/** Lê "30", "12,5" ou "30%" e devolve "12.5". `null` quando não entende. */
export function parsePercent(typed: string): string | null {
  const text = typed.replace(/[\s%]/g, '');
  if (!/^\d{1,4}(,\d{1,2})?$/.test(text)) return null;
  const percent = text.replace(',', '.');
  return toParts(percent) <= toParts('1000') ? percent : null;
}

/** Lê "8" ou "7,5" e devolve "7.5". `null` quando não entende. */
export function parseHours(typed: string): string | null {
  const text = typed.trim();
  if (!/^\d{1,2}(,\d{1,2})?$/.test(text)) return null;
  const hours = text.replace(',', '.');
  const parts = toParts(hours);
  return parts > 0n && parts <= toParts('24') ? hours : null;
}

const NUMBER = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

/** "12.5" vira "12,5%". */
export const formatPercent = (percent: string): string =>
  `${NUMBER.format(percent as `${number}`)}%`;

/** "7.5" vira "7,5 horas". */
export const formatHours = (hours: string): string =>
  `${NUMBER.format(hours as `${number}`)} ${toParts(hours) <= toParts('1') ? 'hora' : 'horas'}`;

const HUNDRED = 100n;

/** `part` em % de `total`, com uma casa. Nulo se o total é zero. */
function percentOf(part: string, total: string): string | null {
  const [value, whole] = [toParts(part), toParts(total)];
  if (whole <= 0n) return null;
  const tenths = divideCents((value < 0n ? -value : value) * HUNDRED * 10n, whole);
  return `${value < 0n ? '-' : ''}${tenths / 10n}.${tenths % 10n}`;
}

/** Quanto o preço de hoje dá de lucro, em % sobre o custo. Nulo se o custo é zero. */
export const profitPercentOf = (price: string, cost: string): string | null =>
  percentOf(fromParts(toParts(price) - toParts(cost)), cost);

/** O mesmo lucro visto do outro lado: 30% sobre o custo são 23,1% do preço. */
export const shareOfPrice = (profit: string, price: string): string | null =>
  percentOf(profit, price);
