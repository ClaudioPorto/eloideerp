import { addMonths, formatMonth } from './dates';

/** Meses AAAA-MM, do primeiro ao último, com os dois. */
export interface Months {
  from: string;
  to: string;
}

/** O que uma tela de análise mostra e com o que compara. */
export interface PeriodView extends Months {
  title: string;
  previous: Months;
  /** Para completar "vs.": "mês anterior". */
  previousLabel: string;
  /** Para completar "em comparação com": "o mês anterior". */
  previousText: string;
}

export const monthView = (month: string): PeriodView => {
  const before = addMonths(month, -1);
  return {
    from: month,
    to: month,
    title: formatMonth(month),
    previous: { from: before, to: before },
    previousLabel: 'mês anterior',
    previousText: 'o mês anterior',
  };
};

/** O ano corrente vai só até o mês atual e se compara com os mesmos meses do ano anterior. */
export function yearView(year: number, today: string): PeriodView {
  const isCurrent = today.startsWith(String(year));
  const last = isCurrent ? today.slice(5, 7) : '12';
  return {
    from: `${year}-01`,
    to: `${year}-${last}`,
    title: last === '12' ? String(year) : `${year}, até agora`,
    previous: { from: `${year - 1}-01`, to: `${year - 1}-${last}` },
    previousLabel: last === '12' ? 'ano anterior' : `mesmos meses de ${year - 1}`,
    previousText: last === '12' ? 'o ano anterior' : `os mesmos meses de ${year - 1}`,
  };
}

/** Os `count` meses que terminam em `month`. */
export const lastMonths = (month: string, count: number): string[] =>
  Array.from({ length: count }, (_, index) => addMonths(month, index - count + 1));
