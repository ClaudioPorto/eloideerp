import { sumAmounts } from './money';

/** Menor valor "redondo" (1, 2, 2,5 ou 5 vezes uma potência de 10) que cobre `max`. */
export function niceCeiling(max: number): number {
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].find((value) => value * power >= max) ?? 10;
  return step * power;
}

export interface Scale {
  low: number;
  high: number;
  /** De cima para baixo. */
  ticks: number[];
}

/** Em quantas partes o eixo se divide, mais ou menos. */
const STEPS = 4;

/** Eixo com valores redondos que cobre todos os números e sempre inclui o zero. */
export function scaleOf(values: number[]): Scale {
  const [min, max] = [Math.min(0, ...values), Math.max(0, ...values)];
  const step = niceCeiling((max - min) / STEPS);
  const [first, last] = [Math.floor(min / step), Math.max(Math.ceil(max / step), 1)];
  const ticks = Array.from({ length: last - first + 1 }, (_, index) => (last - index) * step);
  return { low: first * step, high: last * step, ticks };
}

/** Em que altura do gráfico fica um valor, de 0 a 100. */
export const heightOf = (value: number, { low, high }: Scale) =>
  ((value - low) / (high - low)) * 100;

/** Soma cada valor com os anteriores. */
export function accumulate(values: number[]): number[] {
  let total = 0;
  return values.map((value) => (total += value));
}

export interface Share {
  id: string;
  name: string;
  amount: string;
}

export const OTHERS = 'outros';

/** Os maiores e, somado em "Outros", o que passar de `max` fatias. O que é zero fica de fora. */
export function topShares(items: Share[], max = 5): Share[] {
  // O número só define a ordem; a soma é feita em centavos.
  const sorted = items
    .filter(({ amount }) => Number(amount) > 0)
    .sort((a, b) => Number(b.amount) - Number(a.amount));
  if (sorted.length <= max) return sorted;
  const rest = sorted.slice(max - 1).map(({ amount }) => amount);
  return [...sorted.slice(0, max - 1), { id: OTHERS, name: 'Outros', amount: sumAmounts(rest) }];
}
