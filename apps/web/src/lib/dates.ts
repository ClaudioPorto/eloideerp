/** Apresenta AAAA-MM-DD. Não passa por `Date`, que mudaria o dia conforme o fuso. */
export const formatDate = (date: string): string => date.split('-').reverse().join('/');

const SAO_PAULO = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Dia corrente no horário de Brasília, como AAAA-MM-DD. */
export const todayInBrazil = (now = new Date()): string => SAO_PAULO.format(now);

/** Aceita um mês AAAA-MM entre 2000 e 2099, os limites da API. */
export const isMonth = (value: unknown): value is string =>
  typeof value === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);

/** Aceita um ano entre 2000 e 2099, os limites da API. */
export const isYear = (value: unknown): value is string =>
  typeof value === 'string' && /^20\d{2}$/.test(value);

/** Avança ou volta `count` meses a partir de um mês AAAA-MM. */
export function addMonths(month: string, count: number): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}

/** Avança ou volta `count` dias a partir de um dia AAAA-MM-DD. */
export function addDays(date: string, count: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + count)).toISOString().slice(0, 10);
}

const MONTH_NAME = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

/** "2026-12" vira "dezembro de 2026". */
export const formatMonth = (month: string): string =>
  MONTH_NAME.format(new Date(`${month}-01T00:00:00Z`));
