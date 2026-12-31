import { formatRate } from './collaborators';
import { formatReais, sumAmounts } from './money';
import type { Contact, HourlyRate, RatePlan, RecurringTitle, SelfEmployedKind } from './session';

export const WORK_AS: Record<SelfEmployedKind, string> = {
  MEI: 'MEI, com CNPJ',
  INDIVIDUAL: 'Autônomo, só com CPF',
};

/** Para onde vai o que a pessoa recebe no mês. A soma é o total a cobrar. */
export function rateLines({ plan, result }: NonNullable<HourlyRate>): [string, string][] {
  const { withheld, contributionPercent } = result;
  const lines: [string, string][] = [
    ['Ganho da pessoa', plan.desiredPay],
    ['Guardar para as férias', result.vacation],
    ['Guardar para o 13º', result.thirteenth],
    ...(Number(plan.workExpenses) > 0
      ? [['Gastos do trabalho', plan.workExpenses] as [string, string]]
      : []),
    ...(plan.workAs === 'MEI'
      ? [['Guia do MEI (DAS)', result.das] as [string, string]]
      : [
          [
            `INSS (${formatRate(contributionPercent)}${withheld ? ', descontado por você' : ''})`,
            result.socialSecurity,
          ] as [string, string],
          ['Imposto de renda', result.incomeTax] as [string, string],
        ]),
  ];
  return lines.map(([label, value]) => [label, formatReais(value)]);
}

/** O que já dá para saber do cadastro, antes de alguém informar. */
export function suggestedPlan(
  { id, document }: Pick<Contact, 'id' | 'document'>,
  recurring: Pick<RecurringTitle, 'kind' | 'amount' | 'contact'>[],
): Omit<RatePlan, 'desiredPay'> {
  const rent = recurring.filter(({ kind, contact }) => kind === 'INCOME' && contact?.id === id);
  return {
    workAs: document?.length === 11 ? 'INDIVIDUAL' : 'MEI',
    workExpenses: sumAmounts(rent.map(({ amount }) => amount)),
    daysPerMonth: 22,
    hoursPerDay: '8',
  };
}

/** "7,5" ou "7:30" vira "7.5". `null` se não dá para entender. A API confere o limite. */
export function parseHours(typed: string): string | null {
  const text = typed.trim();
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(text);
  if (clock) return String(Number(clock[1]) + Math.round((Number(clock[2]) * 100) / 60) / 100);
  return /^\d{1,2}(,\d{1,2})?$/.test(text) ? text.replace(',', '.') : null;
}

/** "7.5" vira "7,5". */
export const formatHours = (hours: string): string => hours.replace('.', ',');
