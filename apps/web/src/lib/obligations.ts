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
