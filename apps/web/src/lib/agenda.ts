import { addDays, formatDate } from './dates';
import type { Notice } from './notices';
import type { Appointment, AppointmentStatus } from './session';

/** Situações na ordem em que acontecem, com a cor de cada uma. */
export const APPOINTMENT_STATUS = {
  PENDING: { label: 'Falta confirmar', tone: 'warning' },
  CONFIRMED: { label: 'Confirmado', tone: 'success' },
  DONE: { label: 'Atendido', tone: 'neutral' },
  MISSED: { label: 'Não compareceu', tone: 'action' },
  CANCELLED: { label: 'Cancelado', tone: 'action' },
} as const satisfies Record<AppointmentStatus, { label: string; tone: string }>;

/** Quantos dias para trás e para a frente os resumos da agenda olham. */
export const AGENDA_DAYS = 30;

/** Os sete dias da semana de `date`, a partir da segunda-feira. */
export function weekOf(date: string): string[] {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const monday = addDays(date, -((weekday + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

const WEEKDAY = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short' });
const DAY_AND_MONTH = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
});
const format = (formatter: Intl.DateTimeFormat, date: string) =>
  formatter.format(new Date(`${date}T00:00:00Z`)).replaceAll('.', '');

/** "2026-03-10" vira "ter". */
export const formatWeekday = (date: string) => format(WEEKDAY, date);

/** "2026-03-10" vira "10 de mar". */
export const formatDayAndMonth = (date: string) => format(DAY_AND_MONTH, date);

/** Quem atende: do cadastro ou, nos mais antigos, o nome escrito. */
export const whoServes = ({ professional, assignee }: Appointment) =>
  professional?.name ?? assignee;

const isOpen = ({ status }: Appointment) => status === 'PENDING' || status === 'CONFIRMED';

/** Os que ainda vão acontecer, do mais próximo ao mais distante. `now` é HH:MM. */
export const upcoming = (appointments: Appointment[], today: string, now: string) =>
  appointments.filter(
    (item) => isOpen(item) && (item.date > today || (item.date === today && item.end > now)),
  );

/** Falta confirmar e ainda não passou. */
export const toConfirm = (appointments: Appointment[], today: string) =>
  appointments.filter(({ status, date }) => status === 'PENDING' && date >= today);

/** O dia passou, e a pessoa não disse se aconteceu. */
export const withoutOutcome = (appointments: Appointment[], today: string) =>
  appointments.filter((item) => isOpen(item) && item.date < today);

/**
 * Os que começam antes de o mesmo profissional terminar outro. Só avisa: quem espera a tinta agir
 * pode atender outra pessoa. `appointments` vem na ordem do relógio.
 */
export function clashes(appointments: Appointment[], today: string): Appointment[] {
  const busyUntil = new Map<string, string>();
  return appointments.filter((item) => {
    if (!item.professional || !isOpen(item) || item.date < today) return false;
    const key = `${item.date} ${item.professional.id}`;
    const until = busyUntil.get(key) ?? '';
    if (item.end > until) busyUntil.set(key, item.end);
    return item.start < until;
  });
}

const HOUR = 60;
const minutesOf = (time: string) => Number(time.slice(0, 2)) * HOUR + Number(time.slice(3));

/** Horário comercial, que cresce para caber o que for marcado fora dele. */
export function hoursOf(appointments: Appointment[]): { first: number; last: number } {
  return {
    first: Math.min(8, ...appointments.map(({ start }) => Math.floor(minutesOf(start) / HOUR))),
    last: Math.max(18, ...appointments.map(({ end }) => Math.ceil(minutesOf(end) / HOUR))),
  };
}

export interface Placed {
  appointment: Appointment;
  /** Horas desde o começo da grade, e quantas dura. */
  top: number;
  height: number;
  /** Os que se cruzam dividem a largura do dia em partes iguais. */
  lane: number;
  lanes: number;
}

/** Posição de cada compromisso de um dia. `day` vem na ordem do relógio. */
export function placeDay(day: Appointment[], firstHour: number): Placed[] {
  const placed: Placed[] = [];
  let group: Placed[] = [];
  // Quando cada faixa do grupo fica livre.
  let free: number[] = [];
  const close = () => {
    for (const item of group) item.lanes = free.length;
    placed.push(...group);
    group = [];
    free = [];
  };
  for (const appointment of day) {
    const [start, end] = [minutesOf(appointment.start), minutesOf(appointment.end)];
    if (free.every((time) => time <= start)) close();
    const available = free.findIndex((time) => time <= start);
    const lane = available === -1 ? free.length : available;
    free[lane] = end;
    group.push({
      appointment,
      top: start / HOUR - firstHour,
      height: (end - start) / HOUR,
      lane,
      lanes: 1,
    });
  }
  close();
  return placed;
}

/** Soma uma hora sem passar do fim do dia. */
export function hourAfter(time: string): string {
  const minutes = Math.min(minutesOf(time) + HOUR, 24 * HOUR - 1);
  return [Math.floor(minutes / HOUR), minutes % HOUR]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

/** Conversa no WhatsApp com o pedido de confirmação já escrito. Só para celular. */
export function confirmationLink(
  { contact, professional, title, date, start, place }: Appointment,
  phone: string | null | undefined,
): string | null {
  if (!contact || phone?.length !== 11) return null;
  const text = [
    `Olá, ${contact.name}!`,
    `Posso confirmar: ${title}, dia ${formatDate(date)}, às ${start}${professional ? `, com ${professional.name}` : ''}?`,
    ...(place ? [`Local: ${place}.`] : []),
  ].join(' ');
  return `https://wa.me/55${phone}?${new URLSearchParams({ text })}`;
}

/** Semana de `date`, de todos ou de um profissional. */
export const agendaPath = (date: string, professionalId?: string) =>
  `/agenda?semana=${date}${professionalId ? `&profissional=${professionalId}` : ''}`;

/** O dia, com uma coluna para cada profissional. */
export const dayPath = (date: string) => `/agenda?dia=${date}`;

/** O que falta confirmar até amanhã e o que passou sem a pessoa dizer se aconteceu. */
export function appointmentNotices(appointments: Appointment[], today: string): Notice[] {
  const tomorrow = addDays(today, 1);
  const notice = (item: Appointment, text: string, action: string): Notice => ({
    id: `agenda-${item.id}`,
    group: 'appointment',
    title: item.contact ? `${item.title}, ${item.contact.name}` : item.title,
    text,
    href: agendaPath(item.date),
    action,
  });
  return [
    ...toConfirm(appointments, today)
      .filter(({ date }) => date <= tomorrow)
      .map((item) =>
        notice(
          item,
          `${item.date === today ? 'Hoje' : 'Amanhã'}, às ${item.start}. Falta confirmar.`,
          'Confirmar',
        ),
      ),
    ...withoutOutcome(appointments, today).map((item) =>
      notice(item, `Era em ${formatDate(item.date)}. Diga se aconteceu.`, 'Dizer se aconteceu'),
    ),
  ];
}
