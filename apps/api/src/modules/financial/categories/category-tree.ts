/** A categoria e as que a reúnem, da mais próxima até a principal. */
export function lineage<Category extends { id: string; parentId: string | null }>(
  categories: ReadonlyMap<string, Category>,
  id: string,
): Category[] {
  const found: Category[] = [];
  let current = categories.get(id);
  while (current && !found.includes(current)) {
    found.push(current);
    current = current.parentId === null ? undefined : categories.get(current.parentId);
  }
  return found;
}
