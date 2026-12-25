import { expect, it } from 'vitest';
import { parseDocument } from './document.ts';

it.each([
  ['529.982.247-25', '52998224725'],
  ['111.444.777-35', '11144477735'],
  ['12.ABC.345/01de-35', '12ABC34501DE35'],
])('aceita %s', (typed, stored) => {
  expect(parseDocument(typed)).toBe(stored);
});

it.each(['529.982.247-24', '111.111.111-11', '5299822472', '12ABC34501DE34', 'abc', ''])(
  'recusa %j',
  (typed) => {
    expect(parseDocument(typed)).toBeNull();
  },
);
