import { expect, it } from 'vitest';
import { lineage } from './category-tree.ts';

const tree = (parents: Record<string, string | null>) =>
  new Map(Object.entries(parents).map(([id, parentId]) => [id, { id, parentId }]));
const ids = (parents: Record<string, string | null>, id: string) =>
  lineage(tree(parents), id).map((category) => category.id);

it('vai da categoria até a principal', () => {
  const parents = { casa: null, luz: 'casa', multa: 'luz', carro: null };
  expect(ids(parents, 'multa')).toEqual(['multa', 'luz', 'casa']);
  expect(ids(parents, 'carro')).toEqual(['carro']);
  expect(ids(parents, 'outra')).toEqual([]);
});

it('termina mesmo se os dados formarem uma volta', () => {
  expect(ids({ a: 'b', b: 'a' }, 'a')).toEqual(['a', 'b']);
});
