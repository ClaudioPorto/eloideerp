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
