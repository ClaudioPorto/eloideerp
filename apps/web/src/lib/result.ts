import { formatShortMonth } from './dates';
import { formatReais } from './money';
import type { Result } from './session';

const NAMES = {
  LATE_FEE: { INCOME: 'Juros e multas recebidos', EXPENSE: 'Juros e multas pagos' },
  DISCOUNT: { INCOME: 'Descontos obtidos', EXPENSE: 'Descontos concedidos' },
};

/** Categorias do mês seguidas dos juros, multas e descontos, que não têm categoria própria. */
export function resultItems(result: Result | null | undefined): Result['categories'] {
  const { categories = [], adjustments = [] } = result ?? {};
  return [
    ...categories,
    ...adjustments.map(({ type, kind, amount }) => ({
      id: `${type}-${kind}`,
      name: NAMES[type][kind],
      kind,
      amount,
    })),
  ];
}

/** "Em nov: R$ 5.900,00", para comparar com o mês da tela. */
export const monthNote = (month: string, value: string | undefined): string | undefined =>
  value && `Em ${formatShortMonth(month)}: ${formatReais(value)}`;
