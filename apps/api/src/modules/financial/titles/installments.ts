import { Prisma } from '../../../generated/prisma/client.ts';
import { fromDbDate } from '../../../shared/time/civil-date.ts';

export const MAX_INSTALLMENTS = 60;

/**
 * Divide o valor em partes iguais. Os centavos que sobram vão um a um para as primeiras, e a soma
 * é sempre o valor inteiro.
 */
export function splitAmount(amount: Prisma.Decimal, count: number): Prisma.Decimal[] {
  const cents = amount.times(100);
  const share = cents.divToInt(count);
  const left = cents.minus(share.times(count)).toNumber();
  return Array.from({ length: count }, (_, index) => share.plus(index < left ? 1 : 0).div(100));
}

/**
 * Vencimento da parcela que vem `months` meses depois da primeira: o mesmo dia ou, se o mês for
 * mais curto, o último dia dele.
 */
export const dueDateAfter = (first: string, months: number): string =>
  dayInMonth(first.slice(0, 7), Number(first.slice(8)), months);

/** O dia `day` do mês (AAAA-MM), `later` meses depois, ou o último dia, se o mês for mais curto. */
export function dayInMonth(month: string, day: number, later = 0): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  // O dia zero é o último do mês anterior; por isso, o mês vai somado de um.
  const lastDay = new Date(Date.UTC(year, number + later, 0));
  return day < lastDay.getUTCDate()
    ? fromDbDate(new Date(Date.UTC(year, number - 1 + later, day)))
    : fromDbDate(lastDay);
}
