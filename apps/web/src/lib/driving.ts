import { addDays, todayInBrazil } from './dates';
import { formatReais, subtractAmounts, sumAmounts, toAmount, toCents } from './money';
import type { DriverGoal, DriverShift, RecurringTitle } from './session';
import { divideToEven, fromParts, toParts } from './stock';

/** Dia de trabalho de um turno: aquele em que ele começou, no horário de Brasília. */
export const dayOf = ({ startedAt }: Pick<DriverShift, 'startedAt'>) =>
  todayInBrazil(new Date(startedAt));

/** Combustíveis usados em um turno, a começar pelo padrão dele. */
export const fuelsOf = ({ fuel, trips }: DriverShift) => {
  const used = trips.map((trip) => trip.fuel ?? fuel);
  const first = trips.length === 0 || used.includes(fuel) ? [fuel] : [];
  return [...new Set([...first, ...used])].filter((item) => item !== null);
};

/** Quanto uma corrida pagou por km, com o meio centavo arredondado para o par. */
export const amountPerKm = (amount: string, kilometers: string): string =>
  toAmount(divideToEven(toCents(amount) * toParts('1'), toParts(kilometers)));

export interface DrivingTotals {
  shifts: number;
  /** Turnos ainda abertos: o que falta neles ainda não entrou na soma. */
  open: number;
  trips: number;
  revenue: string;
  kilometers: string;
  /** Rodados sem passageiro, só dos turnos fechados. */
  emptyKilometers: string;
  /** Combustível e desgaste. Nulo, como a sobra, se falta o combustível de algum veículo. */
  spent: string | null;
  leftover: string | null;
}

/** Soma dos turnos. */
export function totalsOf(shifts: DriverShift[]): DrivingTotals {
  const revenue = sumAmounts(shifts.map((shift) => shift.revenue));
  const known = shifts.flatMap(({ leftover }) => leftover ?? []);
  const leftover = known.length === shifts.length ? sumAmounts(known) : null;
  return {
    shifts: shifts.length,
    open: shifts.filter(({ status }) => status === 'OPEN').length,
    trips: shifts.reduce((total, { trips }) => total + trips.length, 0),
    revenue,
    kilometers: sumKilometers(shifts.map(({ kilometers }) => kilometers)),
    emptyKilometers: sumKilometers(shifts.map(({ emptyKilometers }) => emptyKilometers ?? '0')),
    spent: leftover && subtractAmounts(revenue, leftover),
    leftover,
  };
}

/** Quanto entrou em cada km do painel, também nos rodados sem passageiro. Nulo sem km. */
export function receivedPerKm(shifts: DriverShift[]): string | null {
  const { revenue, kilometers } = totalsOf(shifts);
  const km = toParts(kilometers);
  return km > 0n ? fromParts((toParts(revenue) * toParts('1')) / km) : null;
}

/** A meta de um dia por km, por hora e por minuto. Sem as horas, só por km. */
export function revenuePace(
  { revenue, kilometers }: { revenue: string; kilometers: number },
  hoursPerDay: string | null,
) {
  const day = toParts(revenue);
  const hours = hoursPerDay ? toParts(hoursPerDay) : 0n;
  const perHour = hours > 0n ? (day * toParts('1')) / hours : null;
  return {
    perKm: fromParts(day / BigInt(kilometers)),
    perHour: perHour === null ? null : fromParts(perHour),
    perMinute: perHour === null ? null : fromParts(perHour / 60n),
  };
}

const sumKilometers = (values: string[]) =>
  fromParts(values.reduce((total, value) => total + toParts(value), 0n));

export interface DrivingGroup extends DrivingTotals {
  key: string;
  /** Dias diferentes em que houve turno. */
  days: number;
}

/** Junta os turnos por dia, semana ou veículo, em ordem. */
export function groupShifts(
  shifts: DriverShift[],
  keyOf: (shift: DriverShift) => string,
): DrivingGroup[] {
  return [...Map.groupBy(shifts, keyOf)]
    .map(([key, items]) => ({ key, days: new Set(items.map(dayOf)).size, ...totalsOf(items) }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

/** Segunda-feira da semana de um dia. */
export function weekOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

export type DayStatus = 'TARGET' | 'BILLS' | 'BELOW';

/** O que a sobra de um dia pagou. Nulo se falta a meta ou o custo do veículo. */
export function dayStatus(leftover: string | null, goal: DriverGoal): DayStatus | null {
  const { dailyMinimum, dailyTarget } = goal;
  if (leftover === null || dailyMinimum === null || dailyTarget === null) return null;
  if (toCents(leftover) >= toCents(dailyTarget)) return 'TARGET';
  return toCents(leftover) >= toCents(dailyMinimum) ? 'BILLS' : 'BELOW';
}

/** Diferença até a meta do dia, em uma frase. */
export function targetGap(leftover: string, target: string): string {
  const gap = toCents(leftover) - toCents(target);
  if (gap === 0n) return 'Na meta';
  return gap > 0n
    ? `${formatReais(toAmount(gap))} acima`
    : `Faltaram ${formatReais(toAmount(-gap))}`;
}

export interface BillShare {
  id: string;
  description: string;
  /** Dia do vencimento. */
  day: number;
  amount: string;
  /** Parte da sobra que fica para ela. */
  reserved: string;
  missing: string;
}

/**
 * Divide a sobra entre as contas fixas de despesa, na proporção do valor de cada uma. Nenhuma recebe
 * mais do que custa: o que passar é da pessoa. Os centavos que a divisão deixa vão para as contas
 * que mais perderam no arredondamento, e a soma é sempre a sobra inteira.
 */
export function splitAmongBills(leftover: string, titles: RecurringTitle[]) {
  const bills = titles
    .filter(({ kind }) => kind === 'EXPENSE')
    .map(({ id, description, startDate, amount }) => ({
      ...{ id, description, amount },
      day: Number(startDate.slice(8)),
      cents: toCents(amount),
    }))
    .sort((a, b) => a.day - b.day || a.description.localeCompare(b.description, 'pt-BR'));
  const total = bills.reduce((sum, { cents }) => sum + cents, 0n);
  const made = toCents(leftover);
  const available = made < 0n ? 0n : made > total ? total : made;
  const parts = bills.map(({ cents }) =>
    total === 0n
      ? { floor: 0n, lost: 0n }
      : { floor: (cents * available) / total, lost: (cents * available) % total },
  );
  const spare = available - parts.reduce((sum, { floor }) => sum + floor, 0n);
  const favored = new Set(
    parts
      .map(({ lost }, index) => ({ lost, index }))
      .sort((a, b) => (a.lost === b.lost ? a.index - b.index : a.lost > b.lost ? -1 : 1))
      .slice(0, Number(spare))
      .map(({ index }) => index),
  );
  return {
    bills: bills.map(({ cents, ...bill }, index): BillShare => {
      const reserved = parts[index]!.floor + (favored.has(index) ? 1n : 0n);
      return { ...bill, reserved: toAmount(reserved), missing: toAmount(cents - reserved) };
    }),
    total: toAmount(total),
    reserved: toAmount(available),
    missing: toAmount(total - available),
    /** O que sobra para a pessoa depois das contas. */
    rest: toAmount(made > total ? made - total : 0n),
  };
}
