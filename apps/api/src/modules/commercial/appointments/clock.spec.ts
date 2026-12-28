import { expect, it } from 'vitest';
import { fromMinutes, toMinutes } from './clock.ts';

it.each([
  ['00:00', 0],
  ['09:05', 545],
  ['23:59', 1439],
])('%s são %i minutos', (time, minutes) => {
  expect(toMinutes(time)).toBe(minutes);
  expect(fromMinutes(minutes)).toBe(time);
});
