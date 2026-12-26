interface Link {
  productId: string;
  componentId: string;
}

/**
 * Item de `components` que, por qualquer caminho, leva `product` na própria receita, ou `null`.
 * `links` são as outras receitas da empresa, que não têm ciclo entre si.
 */
export function findCycle(product: string, components: string[], links: Link[]): string | null {
  const recipes = new Map<string, string[]>();
  for (const { productId, componentId } of links) {
    recipes.set(productId, [...(recipes.get(productId) ?? []), componentId]);
  }
  const clean = new Set<string>();
  const reaches = (id: string): boolean => {
    if (id === product) return true;
    if (clean.has(id)) return false;
    if ((recipes.get(id) ?? []).some(reaches)) return true;
    clean.add(id);
    return false;
  };
  return components.find(reaches) ?? null;
}
