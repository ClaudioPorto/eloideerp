import { formatMonth } from './dates';
import type { Obligation } from './session';

/** "DAS de dezembro de 2026" ou "Declaração anual de 2026". */
export const obligationName = ({
  obligation,
  period,
}: Pick<Obligation, 'obligation' | 'period'>): string =>
  obligation === 'DAS'
    ? `DAS de ${formatMonth(period.slice(0, 7))}`
    : `Declaração anual de ${period.slice(0, 4)}`;

export const obligationId = ({ obligation, period }: Obligation) => `${obligation}-${period}`;

const ORDER = { PAST_DUE: 0, PENDING: 1, DONE: 2 } satisfies Record<Obligation['status'], number>;

/** Primeiro as vencidas e as próximas, da mais antiga à mais nova; depois, as últimas registradas. */
export const byUrgency = (items: Obligation[]): Obligation[] =>
  [...items].sort(
    (a, b) =>
      ORDER[a.status] - ORDER[b.status] ||
      a.dueDate.localeCompare(b.dueDate) * (a.status === 'DONE' ? -1 : 1),
  );

/** "paga", "entregues" ou, com as duas juntas, "pagas ou entregues". */
export function doneWord(items: Pick<Obligation, 'obligation'>[]): string {
  const kinds = new Set(items.map(({ obligation }) => obligation));
  const words = [
    ...(kinds.has('DAS') ? ['paga'] : []),
    ...(kinds.has('DASN_SIMEI') ? ['entregue'] : []),
  ];
  return words.map((word) => (items.length === 1 ? word : `${word}s`)).join(' ou ');
}

/** O dia do vencimento. O que ainda não venceu só pode ter sido pago até hoje. */
export const dueOrToday = ({ dueDate }: Pick<Obligation, 'dueDate'>, today: string): string =>
  dueDate < today ? dueDate : today;
