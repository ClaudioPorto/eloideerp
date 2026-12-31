import type { MeiObligation } from '../../../generated/prisma/enums.ts';
import { fromDbDate } from '../../../shared/time/civil-date.ts';

export interface ObligationRule {
  obligation: MeiObligation;
  fromYear: number;
  /** Mês do vencimento, no ano seguinte ao do período. Nulo nas mensais. */
  dueMonth: number | null;
  /** Nulo quando é o último dia do mês. */
  dueDay: number | null;
  movesToBusinessDay: boolean;
}

/** Tempo em que a empresa é MEI. `to` é o primeiro dia fora dele. */
export interface MeiPeriod {
  from: string;
  to: string | null;
}

export interface DueObligation<Rule extends ObligationRule> {
  rule: Rule;
  /** Primeiro dia do mês ou do ano a que a obrigação se refere, como AAAA-MM-DD. */
  period: string;
  dueDate: string;
}

/** Identifica a obrigação de um período dentro da empresa. */
export const obligationKey = (item: { obligation: MeiObligation; period: string }) =>
  `${item.obligation} ${item.period}`;

const day = (year: number, month: number, date: number) =>
  fromDbDate(new Date(Date.UTC(year, month - 1, date)));

/** Sábado e domingo passam para segunda. Feriado bancário não é tratado: a data sai antes da real. */
function nextWeekday(date: string): string {
  const [year, month, number] = date.split('-').map(Number) as [number, number, number];
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (weekday === 6) return day(year, month, number + 2);
  if (weekday === 0) return day(year, month, number + 1);
  return date;
}

function dueDateIn(rule: ObligationRule, year: number, month: number): string {
  // O dia zero é o último do mês anterior.
  const date = rule.dueDay ? day(year, month, rule.dueDay) : day(year, month + 1, 0);
  return rule.movesToBusinessDay ? nextWeekday(date) : date;
}

/**
 * Obrigações que vencem no ano, da primeira à última. Só contam os períodos em que a empresa foi
 * MEI por ao menos um dia, com a regra que valia no ano do período.
 */
export function obligationsDueIn<Rule extends ObligationRule>(
  year: number,
  rules: readonly Rule[],
  meiPeriods: readonly MeiPeriod[],
): DueObligation<Rule>[] {
  const wasMei = (start: string, end: string) =>
    meiPeriods.some(({ from, to }) => from < end && (to === null || to > start));

  const due = (obligation: MeiObligation, start: string, end: string, dueMonth?: number) => {
    const rule = rules
      .filter(
        (item) => item.obligation === obligation && item.fromYear <= Number(start.slice(0, 4)),
      )
      .reduce<Rule | undefined>(
        (latest, item) => (latest && latest.fromYear > item.fromYear ? latest : item),
        undefined,
      );
    const month = dueMonth ?? rule?.dueMonth;
    if (!rule || !month || !wasMei(start, end)) return [];
    return [{ rule, period: start, dueDate: dueDateIn(rule, year, month) }];
  };

  const monthly = Array.from({ length: 12 }, (_, index) => index + 1).flatMap((dueMonth) =>
    due('DAS', day(year, dueMonth - 1, 1), day(year, dueMonth, 1), dueMonth),
  );
  const annual = due('DASN_SIMEI', day(year - 1, 1, 1), day(year, 1, 1));
  return [...monthly, ...annual].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
