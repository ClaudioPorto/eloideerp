import type { ReactNode } from 'react';
import {
  formatDayAndMonth,
  formatWeekday,
  hoursOf,
  APPOINTMENT_STATUS,
  placeDay,
  whoServes,
} from '../../../../lib/agenda';
import { formatLongDay } from '../../../../lib/dates';
import type { Appointment, AppointmentStatus } from '../../../../lib/session';
import { AppointmentButton } from './appointment-actions';
import type { People } from './appointment-form';
import { STATUS_ICONS } from './status-icons';

/** Altura de uma hora no quadro. */
const HOUR_REM = 3.5;

const LOOKS: Record<AppointmentStatus, string> = {
  PENDING: 'border-alerta bg-alerta-claro text-alerta',
  CONFIRMED: 'border-sucesso bg-sucesso-claro text-sucesso',
  DONE: 'border-primaria bg-primaria-claro text-primaria',
  MISSED: 'border-acao bg-acao-claro text-acao',
  CANCELLED: 'border-acao bg-acao-claro text-acao',
};

/** Um dia da semana ou, na visão do dia, um profissional. */
export interface BoardColumn {
  key: string;
  /** Nome completo, para o leitor de tela e as telas estreitas. */
  label: string;
  heading: ReactNode;
  isToday?: boolean;
  /** Na ordem do relógio. */
  appointments: Appointment[];
}

interface BoardProps extends People {
  columns: BoardColumn[];
  /** O que dizer, em telas estreitas, quando não há nada. */
  empty: string;
  /** Se cada horário diz quem atende. */
  showsWho: boolean;
}

export const weekColumns = (
  days: string[],
  today: string,
  appointments: Appointment[],
): BoardColumn[] =>
  days.map((day) => ({
    key: day,
    label: formatLongDay(day),
    heading: (
      <>
        <span className="font-semibold capitalize">{formatWeekday(day)}</span>
        {formatDayAndMonth(day)}
      </>
    ),
    isToday: day === today,
    appointments: appointments.filter(({ date }) => date === day),
  }));

/** Horários em um quadro ou, em telas estreitas, em uma lista por coluna. */
export function Board({ empty, ...props }: BoardProps) {
  return (
    <>
      <Grid {...props} />
      <ColumnList {...props} empty={empty} />
    </>
  );
}

function Grid({ columns, ...props }: Omit<BoardProps, 'empty'>) {
  const { first, last } = hoursOf(columns.flatMap(({ appointments }) => appointments));
  const hours = Array.from({ length: last - first }, (_, index) => first + index);
  const height = `${hours.length * HOUR_REM}rem`;
  return (
    <div className="hidden overflow-x-auto @4xl:block">
      <div
        className="grid"
        style={{ gridTemplateColumns: `3.5rem repeat(${columns.length}, minmax(6rem, 1fr))` }}
      >
        <span />
        {columns.map(({ key, label, heading, isToday }) => (
          <h3
            key={key}
            aria-label={label}
            aria-current={isToday ? 'date' : undefined}
            className="flex min-w-0 flex-col items-center rounded-xl px-1 py-1.5 text-center text-sm wrap-anywhere aria-[current]:bg-acao aria-[current]:text-white"
          >
            {heading}
          </h3>
        ))}
        <div aria-hidden="true" className="relative mt-3" style={{ height }}>
          {hours.map((hour, index) => (
            <span
              key={hour}
              className="absolute right-2 -translate-y-1/2 text-xs"
              style={{ top: `${index * HOUR_REM}rem` }}
            >
              {String(hour).padStart(2, '0')}:00
            </span>
          ))}
        </div>
        {columns.map(({ key, label, isToday, appointments }) => (
          <ul
            key={key}
            aria-label={label}
            className={`relative mt-3 border-l border-areia ${isToday ? 'bg-acao-claro/40' : ''}`}
            style={{
              height,
              backgroundImage: 'linear-gradient(var(--color-areia) 1px, transparent 1px)',
              backgroundSize: `100% ${HOUR_REM}rem`,
            }}
          >
            {placeDay(appointments, first).map((item) => (
              <li
                key={item.appointment.id}
                className="absolute p-0.5"
                style={{
                  top: `${item.top * HOUR_REM}rem`,
                  // Um compromisso curto ainda precisa caber em um toque.
                  height: `${Math.max(item.height * HOUR_REM, 1.75)}rem`,
                  left: `${(item.lane / item.lanes) * 100}%`,
                  width: `${100 / item.lanes}%`,
                }}
              >
                <Block {...props} appointment={item.appointment} />
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

type ItemProps = Omit<BoardProps, 'columns' | 'empty'> & { appointment: Appointment };

function Block({ appointment, showsWho, ...props }: ItemProps) {
  const { title, contact, start, status } = appointment;
  const who = showsWho && whoServes(appointment);
  const Icon = STATUS_ICONS[status];
  return (
    <AppointmentButton
      {...props}
      appointment={appointment}
      className={`flex size-full flex-col items-start justify-start overflow-hidden rounded-lg border-l-4 px-1.5 py-0.5 text-left text-xs leading-tight hover:ring-1 hover:ring-current ${LOOKS[status]}`}
    >
      <span className="w-full truncate font-bold">
        {start} {contact?.name ?? title}
      </span>
      {contact && <span className="w-full truncate">{title}</span>}
      {who && <span className="w-full truncate">Com {who}</span>}
      <span className="flex w-full items-center gap-1 font-medium">
        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
        <span className="truncate">{APPOINTMENT_STATUS[status].label}</span>
      </span>
    </AppointmentButton>
  );
}

function ColumnList({ columns, empty, ...props }: BoardProps) {
  const filled = columns.filter(({ appointments }) => appointments.length > 0);
  if (filled.length === 0) return <p className="@4xl:hidden">{empty}</p>;
  return (
    <div className="flex flex-col gap-4 @4xl:hidden">
      {filled.map(({ key, label, isToday, appointments }) => (
        <section key={key} aria-label={label}>
          <h3 className="mb-2 font-semibold wrap-anywhere first-letter:uppercase">
            {isToday ? `Hoje, ${label}` : label}
          </h3>
          <ul className="flex flex-col gap-2">
            {appointments.map((appointment) => (
              <li key={appointment.id}>
                <ListItem {...props} appointment={appointment} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function ListItem({ appointment, showsWho, ...props }: ItemProps) {
  const { title, contact, start, end, status } = appointment;
  const who = showsWho && whoServes(appointment);
  const Icon = STATUS_ICONS[status];
  return (
    <AppointmentButton
      {...props}
      appointment={appointment}
      className={`flex w-full flex-col items-start rounded-xl border-l-4 px-3 py-2 text-left wrap-anywhere ${LOOKS[status]}`}
    >
      <span className="text-sm">
        {start} às {end}
      </span>
      <span className="font-bold">{contact?.name ?? title}</span>
      {contact && <span className="text-sm">{title}</span>}
      {who && <span className="text-sm">Com {who}</span>}
      <span className="flex items-center gap-1 text-sm font-medium">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {APPOINTMENT_STATUS[status].label}
      </span>
    </AppointmentButton>
  );
}
