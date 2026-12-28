import type { Category } from './session';

/** Separa os níveis de uma categoria, como em "Manutenção › Troca de óleo". */
const SEPARATOR = ' › ';

export interface PlacedCategory extends Category {
  /** Nome com o das categorias que a reúnem. */
  path: string;
  /** Categorias que a reúnem, da principal até ela, com ela. */
  lineage: string[];
}

/** Cada categoria seguida das suas subcategorias, na ordem em que vieram. */
export function placeCategories(categories: Category[]): PlacedCategory[] {
  const ids = new Set(categories.map(({ id }) => id));
  const place = (parentId: string | null, above?: PlacedCategory): PlacedCategory[] =>
    categories
      .filter((item) => parentOf(item) === parentId)
      .flatMap((item) => {
        const placed = {
          ...item,
          path: above ? above.path + SEPARATOR + item.name : item.name,
          lineage: [...(above?.lineage ?? []), item.id],
        };
        return [placed, ...place(item.id, placed)];
      });
  // Sem a categoria pai na lista, aparece como principal.
  const parentOf = ({ parentId }: Category) =>
    parentId !== null && ids.has(parentId) ? parentId : null;
  return place(null);
}

/** Onde uma categoria pode ficar: do mesmo tipo, ativa e fora dela mesma. */
export const possibleParents = (
  categories: Category[],
  kind: Category['kind'],
  categoryId?: string,
): PlacedCategory[] =>
  placeCategories(categories).filter(
    (item) =>
      item.kind === kind &&
      !item.archived &&
      (categoryId === undefined || !item.lineage.includes(categoryId)),
  );

/** Filtro de uma lista por categoria. Escolher uma traz também o que está nas subcategorias. */
export function categoryFilter(categories: Category[], used: { id: string; name: string }[]) {
  const placed = placeCategories(categories);
  const byId = new Map(placed.map((item) => [item.id, item]));
  const lineageOf = (id: string) => byId.get(id)?.lineage ?? [id];
  const shown = new Set(used.flatMap(({ id }) => lineageOf(id)));
  return {
    options: Object.fromEntries([
      ...placed.filter(({ id }) => shown.has(id)).map(({ id, path }) => [id, path]),
      ...used.filter(({ id }) => !byId.has(id)).map(({ id, name }) => [id, name]),
    ]) as Record<string, string>,
    lineageOf,
    /** Categoria principal em que os valores desta somam. */
    rootOf: ({ id, name }: { id: string; name: string }) => {
      const { id: rootId, name: rootName } = byId.get(lineageOf(id)[0]!) ?? { id, name };
      return { id: rootId, name: rootName };
    },
    /** Nome com o das categorias que a reúnem, para a busca achar por qualquer um. */
    pathOf: ({ id, name }: { id: string; name: string }) => byId.get(id)?.path ?? name,
  };
}

export type CategoryFilter = ReturnType<typeof categoryFilter>;
