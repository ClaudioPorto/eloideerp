import { expect, it } from 'vitest';
import { niceCeiling } from './chart';

it.each([
  [0, 1],
  [1, 1],
  [100.1, 200],
  [2100, 2500],
  [81_000, 100_000],
])('para %d, o eixo vai até %d', (max, ceiling) => {
  expect(niceCeiling(max)).toBe(ceiling);
});
