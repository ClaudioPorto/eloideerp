import type { ActionResult } from '../../../../lib/api-client';
import type { Category, CategoryKind } from '../../../../lib/session';

/** Opções de uma lista de seleção: identificador e nome. */
export const byId = (items: { id: string; name: string }[]) =>
  Object.fromEntries(items.map(({ id, name }) => [id, name]));

/** Categorias separadas em receitas e despesas, sem grupo vazio. */
export function categoryGroups(categories: Category[]) {
  const ofKind = (kind: CategoryKind) => byId(categories.filter((item) => item.kind === kind));
  return Object.fromEntries(
    Object.entries({ Receitas: ofKind('INCOME'), Despesas: ofKind('EXPENSE') }).filter(
      ([, items]) => Object.keys(items).length > 0,
    ),
  );
}

export const INVALID_AMOUNT: ActionResult = {
  ok: false,
  message: 'Informe o valor em reais, como 1.234,56.',
};
