import { formatDate, isDay } from './dates';
import { dayInMonth } from './invoices';
import { formatReais, toAmount, toCents, withCents } from './money';
import { divideCents } from './salary';
import type { ExtraCost, RecurringTitle, VehicleBill } from './session';

type Installments = Pick<NonNullable<VehicleBill['installments']>, 'total' | 'paid'>;

/** Vencimento `later` meses depois de `date`: o mesmo dia ou o último, em mês mais curto. */
const dueAfter = (date: string, later: number): string =>
  dayInMonth(date.slice(0, 7), Number(date.slice(8)), later);

export const lastDueDateOf = (nextDueDate: string, { total, paid }: Installments): string =>
  dueAfter(nextDueDate, total - paid - 1);

/** As parcelas que faltam, da próxima à última. */
export const upcomingInstallments = (nextDueDate: string, { total, paid }: Installments) =>
  Array.from({ length: Math.max(total - paid, 0) }, (_, index) => ({
    number: paid + index + 1,
    dueDate: dueAfter(nextDueDate, index),
  }));

/** Em que parcela está a conta fixa e quando acaba. Nulo se repete sem limite. */
export function installmentText({ installments }: Pick<RecurringTitle, 'installments'>) {
  if (!installments) return null;
  const { total, paid, lastDueDate } = installments;
  return paid >= total
    ? `As ${total} parcelas estão pagas`
    : `Parcela ${paid + 1} de ${total}, a última em ${formatDate(lastDueDate)}`;
}

/**
 * O que a conta pesa no custo do ano, como na API. Com a perda de valor informada, o preço do
 * veículo já está nela: do financiamento, entram só os juros.
 */
export function yearlyCostOf(extra: ExtraCost, hasDepreciation: boolean): string {
  const perYear = toCents(extra.amount) * (extra.period === 'MONTH' ? 12n : 1n);
  const total = extra.bill?.installments?.total;
  if (!hasDepreciation || !extra.financedAmount || !total) return toAmount(perYear);
  const principal = toCents(extra.financedAmount) * 12n;
  const interest = perYear * BigInt(total) - principal;
  return toAmount(interest > 0n ? divideCents(interest, BigInt(total)) : 0n);
}

/** O que a pessoa digitou, em uma frase, para ela conferir antes de salvar. */
export function planText(nextDueDate: string, amount: string | null, plan: Installments | null) {
  if (!isDay(nextDueDate)) return null;
  if (!plan) {
    return `Repete todo mês a partir de ${formatDate(nextDueDate)}, sem data para acabar.`;
  }
  const { total, paid } = plan;
  if (paid >= total) return null;
  const left = total - paid;
  const value =
    amount && ` Falta pagar ${formatReais(toAmount(toCents(withCents(amount)) * BigInt(left)))}.`;
  return `A próxima é a parcela ${paid + 1} de ${total}, e a última vence em ${formatDate(lastDueDateOf(nextDueDate, plan))}.${value ?? ''}`;
}
