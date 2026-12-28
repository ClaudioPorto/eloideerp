import {
  formatDayAndMonth,
  formatWeekday,
  hoursOf,
  APPOINTMENT_STATUS,
  placeDay,
} from '../../../../lib/agenda';
import { formatLongDay } from '../../../../lib/dates';
import type { Appointment, AppointmentStatus, Contact } from '../../../../lib/session';
import { AppointmentButton } from './appointment-actions';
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

interface WeekProps {
  companyId: string;
  days: string[];
  today: string;
  /** Os da semana, na ordem do relógio. */
  appointments: Appointment[];
  /** Só os ativos. */
  contacts: Contact[];
}

/** A semana em quadro de horários ou, em telas estreitas, em uma lista por dia. */
export function Week(props: WeekProps) {
  return (
    <>
      <Grid {...props} />
      <DayList {...props} />
    </>
  );
}

const inDay = (appointments: Appointment[], day: string) =>
  appointments.filter(({ date }) => date === day);

function Grid({ days, today, appointments, ...props }: WeekProps) {
  const { first, last } = hoursOf(appointments);
  const hours = Array.from({ length: last - first }, (_, index) => first + index);
  const height = `${hours.length * HOUR_REM}rem`;
  return (
    <div className="hidden grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] @4xl:grid">
      <span />
      {days.map((day) => (
        <h3
          key={day}
          aria-label={formatLongDay(day)}
          aria-current={day === today ? 'date' : undefined}
          className="flex flex-col items-center rounded-xl py-1.5 text-sm aria-[current]:bg-acao aria-[current]:text-white"
        >
          <span className="font-semibold capitalize">{formatWeekday(day)}</span>
          {formatDayAndMonth(day)}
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
      {days.map((day) => (
        <ul
          key={day}
          aria-label={formatLongDay(day)}
          className={`relative mt-3 border-l border-areia ${day === today ? 'bg-acao-claro/40' : ''}`}
          style={{
            height,
            backgroundImage: 'linear-gradient(var(--color-areia) 1px, transparent 1px)',
            backgroundSize: `100% ${HOUR_REM}rem`,
          }}
        >
          {placeDay(inDay(appointments, day), first).map((item) => (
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
  );
}

function Block({
  appointment,
  ...props
}: Pick<WeekProps, 'companyId' | 'contacts'> & { appointment: Appointment }) {
  const { title, contact, start, status } = appointment;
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
      <span className="flex w-full items-center gap-1 font-medium">
        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
        <span className="truncate">{APPOINTMENT_STATUS[status].label}</span>
      </span>
    </AppointmentButton>
  );
}

function DayList({ days, today, appointments, ...props }: WeekProps) {
  const filled = days.filter((day) => inDay(appointments, day).length > 0);
  if (filled.length === 0) return <p className="@4xl:hidden">Nada marcado nesta semana.</p>;
  return (
    <div className="flex flex-col gap-4 @4xl:hidden">
      {filled.map((day) => (
        <section key={day} aria-label={formatLongDay(day)}>
          <h3 className="mb-2 font-semibold first-letter:uppercase">
            {day === today ? 'Hoje' : formatWeekday(day)}, {formatDayAndMonth(day)}
          </h3>
          <ul className="flex flex-col gap-2">
            {inDay(appointments, day).map((appointment) => (
              <li key={appointment.id}>
                <DayItem {...props} appointment={appointment} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function DayItem({
  appointment,
  ...props
}: Pick<WeekProps, 'companyId' | 'contacts'> & { appointment: Appointment }) {
  const { title, contact, start, end, status } = appointment;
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
      <span className="flex items-center gap-1 text-sm font-medium">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {APPOINTMENT_STATUS[status].label}
      </span>
    </AppointmentButton>
  );
}
