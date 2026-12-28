import { expect, it } from 'vitest';
import { accumulate, heightOf, niceCeiling, OTHERS, scaleOf, topShares } from './chart';

it.each([
  [0, 1],
  [1, 1],
  [100.1, 200],
  [2100, 2500],
  [81_000, 100_000],
])('para %d, o eixo vai até %d', (max, ceiling) => {
  expect(niceCeiling(max)).toBe(ceiling);
});

it('o eixo inclui o zero e cobre os valores negativos', () => {
  expect(scaleOf([0, 7350])).toEqual({ low: 0, high: 8000, ticks: [8000, 6000, 4000, 2000, 0] });
  const scale = scaleOf([-150, 300]);
  expect(scale).toEqual({ low: -200, high: 400, ticks: [400, 200, 0, -200] });
  expect(heightOf(-200, scale)).toBe(0);
  expect(heightOf(400, scale)).toBe(100);
  expect(scaleOf([0, 0]).high).toBeGreaterThan(0);
});

it('acumula mês a mês', () => {
  expect(accumulate([100, -30, 5])).toEqual([100, 70, 75]);
});

it('junta em "Outros" o que passa de cinco fatias, sem perder centavos', () => {
  const share = (id: string, amount: string) => ({ id, name: id, amount });
  const items = [
    share('a', '1.10'),
    share('b', '9.00'),
    share('c', '8.00'),
    share('d', '7.00'),
    share('e', '6.00'),
    share('zero', '0.00'),
  ];
  expect(topShares(items).map(({ id }) => id)).toEqual(['b', 'c', 'd', 'e', 'a']);
  expect(topShares([...items, share('f', '0.20')]).at(-1)).toEqual({
    id: OTHERS,
    name: 'Outros',
    amount: '1.30',
  });
});
