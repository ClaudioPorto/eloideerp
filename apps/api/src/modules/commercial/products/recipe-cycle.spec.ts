import { expect, it } from 'vitest';
import { findCycle } from './recipe-cycle.ts';

const links = [
  { productId: 'recheio', componentId: 'leite' },
  { productId: 'recheio', componentId: 'calda' },
  { productId: 'calda', componentId: 'açúcar' },
];

it('aceita receita dentro de receita', () => {
  expect(findCycle('bolo', ['farinha', 'recheio', 'calda', 'açúcar'], links)).toBeNull();
});

it.each([
  ['recheio', ['leite', 'recheio'], 'recheio'],
  ['calda', ['açúcar', 'recheio'], 'recheio'],
  ['açúcar', ['recheio'], 'recheio'],
])('acha o que levaria %s a si mesmo', (product, components, expected) => {
  expect(findCycle(product, components, links)).toBe(expected);
});
