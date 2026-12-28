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

const SAO_PAULO_TIME = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  hour: '2-digit',
  minute: '2-digit',
});

/** Hora corrente no horário de Brasília, como HH:MM. */
export const timeInBrazil = (now = new Date()): string => SAO_PAULO_TIME.format(now);

/** Aceita um dia que existe, AAAA-MM-DD, entre 2000 e 2099, os limites da API. */
export const isDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^20\d{2}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  addDays(value, 0) === value;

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

const MONTH_SHORT = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'short' });

/** "2026-12" vira "dez". */
export const formatShortMonth = (month: string): string =>
  MONTH_SHORT.format(new Date(`${month}-01T00:00:00Z`)).replace('.', '');

const LONG_DAY = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** "2026-12-24" vira "quinta-feira, 24 de dezembro de 2026". */
export const formatLongDay = (date: string): string =>
  LONG_DAY.format(new Date(`${date}T00:00:00Z`));
