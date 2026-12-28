/** Quanto um número mudou desde o período anterior. */
export interface Trend {
  direction: 'up' | 'down' | 'same';
  /** "+12,8%". */
  text: string;
  /** Se a mudança é boa para a empresa. Nulo se não dá para dizer. */
  isGood: boolean | null;
}

const PERCENT = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});

/**
 * Compara com o período anterior. `undefined` se nele não havia nada ou havia prejuízo, porque a
 * porcentagem não diria nada.
 */
export function trendOf(
  now: string | number,
  before: string | number | undefined,
  better: 'up' | 'down' | null = 'up',
): Trend | undefined {
  const [current, previous] = [Number(now), Number(before ?? 0)];
  if (previous <= 0) return undefined;
  const change = Math.round((current / previous - 1) * 1000) / 1000;
  const direction = change > 0 ? 'up' : change < 0 ? 'down' : 'same';
  return {
    direction,
    text: PERCENT.format(change),
    isGood: better === null || direction === 'same' ? null : direction === better,
  };
}
