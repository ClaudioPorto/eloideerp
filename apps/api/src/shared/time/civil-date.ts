/** Datas sem hora são trocadas como texto AAAA-MM-DD, para não mudarem com o fuso. */

const SAO_PAULO = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Dia corrente no horário de Brasília. */
export function todayInBrazil(now = new Date()): string {
  return SAO_PAULO.format(now);
}

/** Converte para o tipo que o Prisma usa em colunas `DATE`. */
export function toDbDate(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

export function fromDbDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const DAY = 24 * 60 * 60 * 1000;

export const addDays = (date: string, days: number): string =>
  fromDbDate(new Date(toDbDate(date).getTime() + days * DAY));

/**
 * Instante em que um dia acaba no horário de Brasília. O Brasil não tem horário de verão desde 2019,
 * antes do primeiro registro do sistema.
 */
export const endOfDay = (date: string): Date => new Date(`${addDays(date, 1)}T03:00:00Z`);

/** Quantos dias há de uma data até a outra. */
export const daysBetween = (from: string, to: string): number =>
  (toDbDate(to).getTime() - toDbDate(from).getTime()) / DAY;

/** Meses AAAA-MM, do primeiro ao último, com os dois. */
export interface Period {
  from: string;
  to: string;
}

/** Os meses de um período, em ordem. */
export function monthsOf({ from, to }: Period): string[] {
  const [year, number] = from.split('-').map(Number) as [number, number];
  const months: string[] = [];
  for (let index = 0; ; index++) {
    const month = fromDbDate(new Date(Date.UTC(year, number - 1 + index, 1))).slice(0, 7);
    if (month > to) return months;
    months.push(month);
  }
}

/** Do primeiro dia do período até antes do primeiro dia depois dele, para filtrar datas. */
export const periodRange = ({ from, to }: Period): { gte: Date; lt: Date } => ({
  gte: monthRange(from).gte,
  lt: monthRange(to).lt,
});

/**
 * O mês no horário de Brasília, para filtrar instantes. O Brasil não tem horário de verão desde
 * 2019, antes do primeiro registro do sistema.
 */
export function monthInstants(month: string): { gte: Date; lt: Date } {
  const OFFSET = 3 * 60 * 60 * 1000;
  const { gte, lt } = monthRange(month);
  return { gte: new Date(gte.getTime() + OFFSET), lt: new Date(lt.getTime() + OFFSET) };
}

/** Do primeiro dia do mês (AAAA-MM) até antes do primeiro dia do seguinte, para filtrar datas. */
export function monthRange(month: string): { gte: Date; lt: Date } {
  const [year, number] = month.split('-').map(Number) as [number, number];
  // O mês do `Date.UTC` começa em zero; por isso, `number` já é o seguinte.
  return { gte: toDbDate(`${month}-01`), lt: new Date(Date.UTC(year, number, 1)) };
}

/** Do primeiro dia do ano até antes do primeiro dia do seguinte, para filtrar datas. */
export function yearRange(year: number): { gte: Date; lt: Date } {
  return { gte: toDbDate(`${year}-01-01`), lt: toDbDate(`${year + 1}-01-01`) };
}
