import { addMonths } from './dates';
import { toAmount, toCents } from './money';
import type { Title } from './session';

type Due = Pick<Title, 'kind' | 'dueDate' | 'openAmount'>;

/** "1 a receber e 2 a pagar". `undefined` quando não há nada. */
export function countByKind(items: Pick<Due, 'kind'>[]): string | undefined {
  const income = items.filter(({ kind }) => kind === 'INCOME').length;
  const expense = items.length - income;
  return (
    [income > 0 && `${income} a receber`, expense > 0 && `${expense} a pagar`]
      .filter(Boolean)
      .join(' e ') || undefined
  );
}

/** Quanto vence em cada um dos `count` meses, a partir de `month` (AAAA-MM). */
export function openByMonth(items: Due[], month: string, count: number) {
  return Array.from({ length: count }, (_, index) => {
    const target = addMonths(month, index);
    const total = (wanted: Due['kind']) =>
      toAmount(
        items
          .filter(({ kind, dueDate }) => kind === wanted && dueDate.startsWith(target))
          .reduce((sum, { openAmount }) => sum + toCents(openAmount), 0n),
      );
    return { month: target, income: total('INCOME'), expense: total('EXPENSE') };
  });
}
