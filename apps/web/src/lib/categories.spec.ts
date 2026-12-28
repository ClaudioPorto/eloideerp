import { expect, it } from 'vitest';
import { categoryFilter, placeCategories, possibleParents } from './categories';
import type { Category } from './session';

const category = (
  id: string,
  name: string,
  parentId: string | null = null,
  rest: Partial<Category> = {},
): Category => ({ id, name, parentId, kind: 'EXPENSE', archived: false, ...rest });

const ALL = [
  category('casa', 'Casa'),
  category('filtro', 'Filtro', 'oleo'),
  category('luz', 'Luz', 'casa'),
  category('manutencao', 'Manutenção'),
  category('oleo', 'Troca de óleo', 'manutencao'),
  category('vendas', 'Vendas', null, { kind: 'INCOME' }),
];

it('põe cada subcategoria depois da categoria pai, com o caminho', () => {
  expect(placeCategories(ALL).map(({ path }) => path)).toEqual([
    'Casa',
    'Casa › Luz',
    'Manutenção',
    'Manutenção › Troca de óleo',
    'Manutenção › Troca de óleo › Filtro',
    'Vendas',
  ]);
});

it('sem a categoria pai na lista, a subcategoria continua aparecendo', () => {
  expect(placeCategories([category('luz', 'Luz', 'casa')]).map(({ path }) => path)).toEqual([
    'Luz',
  ]);
});

it('só oferece como pai as ativas do mesmo tipo que não estão dentro dela', () => {
  const ids = (id?: string) => possibleParents(ALL, 'EXPENSE', id).map((item) => item.id);
  expect(ids()).toEqual(['casa', 'luz', 'manutencao', 'oleo', 'filtro']);
  expect(ids('manutencao')).toEqual(['casa', 'luz']);
  const archived = ALL.map((item) => ({ ...item, archived: item.id === 'luz' }));
  expect(possibleParents(archived, 'EXPENSE', 'oleo').map(({ id }) => id)).toEqual([
    'casa',
    'manutencao',
  ]);
});

it('o filtro oferece a categoria pai do que está na lista e traz as subcategorias', () => {
  const filter = categoryFilter(ALL, [
    { id: 'filtro', name: 'Filtro' },
    { id: 'nova', name: 'Nova' },
  ]);
  expect(filter.options).toEqual({
    manutencao: 'Manutenção',
    oleo: 'Manutenção › Troca de óleo',
    filtro: 'Manutenção › Troca de óleo › Filtro',
    nova: 'Nova',
  });
  expect(filter.lineageOf('filtro')).toEqual(['manutencao', 'oleo', 'filtro']);
  expect(filter.rootOf({ id: 'filtro', name: 'Filtro' })).toEqual({
    id: 'manutencao',
    name: 'Manutenção',
  });
  expect(filter.rootOf({ id: 'nova', name: 'Nova' })).toEqual({ id: 'nova', name: 'Nova' });
  expect(filter.lineageOf('nova')).toEqual(['nova']);
  expect(filter.pathOf({ id: 'luz', name: 'Luz' })).toBe('Casa › Luz');
});
