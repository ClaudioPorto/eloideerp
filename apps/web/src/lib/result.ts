import { formatShortMonth } from './dates';
import { formatReais } from './money';
import type { CategoryKind, Result } from './session';

const NAMES = {
  LATE_FEE: { INCOME: 'Juros e multas recebidos', EXPENSE: 'Juros e multas pagos' },
  DISCOUNT: { INCOME: 'Descontos obtidos', EXPENSE: 'Descontos concedidos' },
};

/** Um valor do resultado, com o que ele reúne. */
export interface ResultItem {
  id: string;
  name: string;
  /** Total com as subcategorias. */
  amount: string;
  children: ResultItem[];
}

/**
 * Categorias principais do mês, da maior para a menor, com as subcategorias dentro. Os juros,
 * multas e descontos, que não têm categoria própria, entram como principais.
 */
export function resultItems(result: Result | null | undefined, kind: CategoryKind): ResultItem[] {
  const { categories = [], adjustments = [] } = result ?? {};
  const inside = (parentId: string | null): ResultItem[] =>
    categories
      .filter((category) => category.kind === kind && category.parentId === parentId)
      .map(({ id, name, amount, total }) => {
        const children = inside(id);
        // Sem esta linha, a soma das subcategorias não fecharia com o total.
        if (children.length > 0 && Number(amount) !== 0) {
          children.push({ id: `${id}-direto`, name: `Direto em ${name}`, amount, children: [] });
        }
        return { id, name, amount: total, children: children.sort(byAmount) };
      });
  return [
    ...inside(null),
    ...adjustments
      .filter((adjustment) => adjustment.kind === kind)
      .map(({ type, amount }) => ({
        id: `${type}-${kind}`,
        name: NAMES[type][kind],
        amount,
        children: [],
      })),
  ].sort(byAmount);
}

// O número só define a ordem; o valor exibido vem do texto da API.
const byAmount = (a: ResultItem, b: ResultItem) => Number(b.amount) - Number(a.amount);

/** "Em nov: R$ 5.900,00", para comparar com o mês da tela. */
export const monthNote = (month: string, value: string | undefined): string | undefined =>
  value && `Em ${formatShortMonth(month)}: ${formatReais(value)}`;
