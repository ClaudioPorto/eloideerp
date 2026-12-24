/** Menor valor "redondo" (1, 2, 2,5 ou 5 vezes uma potência de 10) que cobre `max`. */
export function niceCeiling(max: number): number {
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].find((value) => value * power >= max) ?? 10;
  return step * power;
}
