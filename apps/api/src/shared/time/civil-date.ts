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

/** `month` é AAAA-MM. */
export function firstDayOfNextMonth(month: string): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  // O mês do `Date.UTC` começa em zero; por isso, `number` já é o seguinte.
  return fromDbDate(new Date(Date.UTC(year, number, 1)));
}
