import {
  Bell,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Users,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../components/area';
import { DataTable } from '../../../../components/data-table';
import { Chip } from '../../../../components/icon-tile';
import { PageHeader } from '../../../../components/page-header';
import { SideList } from '../../../../components/side-list';
import { Stats } from '../../../../components/stats';
import { cardClass, cardTitleClass, linkClass, stepClass } from '../../../../components/ui';
import {
  AGENDA_DAYS,
  agendaPath,
  APPOINTMENT_STATUS,
  formatDayAndMonth,
  formatWeekday,
  toConfirm,
  upcoming,
  weekOf,
  withoutOutcome,
} from '../../../../lib/agenda';
import { addDays, isDay, timeInBrazil, todayInBrazil } from '../../../../lib/dates';
import {
  type Appointment,
  type Company,
  type Contact,
  getAppointments,
  getContacts,
} from '../../../../lib/session';
import { shareOf } from '../../../../lib/table';
import { requireWorkspace } from '../../../../lib/workspace';
import { AppointmentActions, AppointmentButton } from './appointment-actions';
import { AddAppointment } from './appointment-form';
import { Week } from './week';

export const metadata: Metadata = { title: 'Agenda' };

/** Quantos aparecem ao lado do quadro. */
const MAX_UPCOMING = 5;
const MAX_REMINDERS = 5;

export default async function AgendaPage({ searchParams }: PageProps<'/agenda'>) {
  await requireWorkspace();
  const { semana } = await searchParams;
  const today = todayInBrazil();
  const date = isDay(semana) ? semana : today;
  return (
    <>
      <PageHeader icon={CalendarDays} title="Agenda e atendimento">
        Suas visitas e atendimentos da semana. Toque em um deles para confirmar, remarcar ou dizer
        se aconteceu.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Agenda key={company.id} company={company} date={date} today={today} />}
      </Area>
    </>
  );
}

interface AgendaProps {
  company: Company;
  /** Qualquer dia da semana mostrada. */
  date: string;
  today: string;
}

async function Agenda({ company, date, today }: AgendaProps) {
  const days = weekOf(date);
  const [monday, sunday] = [days[0]!, days[6]!];
  const [around, week, allContacts] = await Promise.all([
    getAppointments(company.id, addDays(today, -AGENDA_DAYS), addDays(today, AGENDA_DAYS)),
    getAppointments(company.id, monday, sunday),
    getContacts(company.id),
  ]);
  const contacts = allContacts.filter(({ archived }) => !archived);
  const active = (items: Appointment[]) => items.filter(({ status }) => status !== 'CANCELLED');
  const waiting = toConfirm(around, today);
  const done = around.filter(({ status }) => status === 'DONE').length;
  const missed = around.filter(({ status }) => status === 'MISSED').length;
  const shared = { companyId: company.id, contacts };
  return (
    <>
      <Stats
        items={[
          {
            label: 'Atendimentos hoje',
            value: String(active(around.filter((item) => item.date === today)).length),
            icon: CalendarCheck,
            tone: 'success',
          },
          {
            label: 'Marcados na semana',
            value: String(active(week).length),
            icon: CalendarDays,
            tone: 'neutral',
          },
          {
            label: 'Falta confirmar',
            value: String(waiting.length),
            icon: Clock,
            tone: 'warning',
          },
          {
            label: 'Comparecimento em 30 dias',
            value: shareOf(done, done + missed) || 'Sem dados',
            icon: Users,
            tone: 'success',
          },
        ]}
      />
      <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <section
            aria-label="Agenda da semana"
            className={`${cardClass} @container flex flex-col gap-4 p-4 sm:p-5`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className={cardTitleClass}>Agenda da semana</h2>
              <WeekNav monday={monday} sunday={sunday} isCurrent={days.includes(today)} />
              <AddAppointment {...shared} date={days.includes(today) ? today : monday} />
            </div>
            <Week {...shared} days={days} today={today} appointments={week} />
          </section>
          <WeekTable {...shared} appointments={week} />
        </div>
        <div className="grid items-start gap-6 md:grid-cols-2 2xl:grid-cols-1">
          <Upcoming
            {...shared}
            appointments={upcoming(around, today, timeInBrazil())}
            today={today}
          />
          <Reminders {...shared} waiting={waiting} past={withoutOutcome(around, today)} />
        </div>
      </div>
    </>
  );
}

function WeekNav({
  monday,
  sunday,
  isCurrent,
}: {
  monday: string;
  sunday: string;
  isCurrent: boolean;
}) {
  return (
    <nav aria-label="Semanas" className="flex flex-wrap items-center gap-2">
      <Link
        href={agendaPath(addDays(monday, -7))}
        aria-label="Semana anterior"
        className={stepClass}
      >
        <ChevronLeft aria-hidden="true" className="size-5" />
      </Link>
      <span className="font-medium">
        {formatDayAndMonth(monday)} a {formatDayAndMonth(sunday)} de {sunday.slice(0, 4)}
      </span>
      <Link href={agendaPath(addDays(monday, 7))} aria-label="Próxima semana" className={stepClass}>
        <ChevronRight aria-hidden="true" className="size-5" />
      </Link>
      {!isCurrent && (
        <Link href="/agenda" className={stepClass}>
          Hoje
        </Link>
      )}
    </nav>
  );
}

interface ListProps {
  companyId: string;
  contacts: Contact[];
}

function WeekTable({ appointments, ...shared }: ListProps & { appointments: Appointment[] }) {
  return (
    <DataTable
      label="Atendimentos da semana"
      searchLabel="Buscar por cliente, serviço ou local"
      title="title"
      columns={[
        { key: 'title', label: 'Serviço', sorts: true },
        { key: 'contact', label: 'Cliente', sorts: true },
        { key: 'when', label: 'Horário', sorts: true },
        { key: 'place', label: 'Local', wide: true },
        { key: 'assignee', label: 'Quem atende', wide: true },
        { key: 'status', label: 'Situação' },
      ]}
      filters={[
        {
          key: 'status',
          label: 'Situação',
          all: 'Todas',
          options: Object.fromEntries(
            Object.entries(APPOINTMENT_STATUS).map(([key, { label }]) => [key, label]),
          ),
        },
      ]}
      empty="Nenhum atendimento nesta semana. Use “Novo agendamento” para marcar."
      rows={appointments.map((appointment) => {
        const { id, title, contact, date, start, place, assignee, status } = appointment;
        const { label, tone } = APPOINTMENT_STATUS[status];
        return {
          id,
          search: [title, contact?.name, place, assignee].join(' '),
          sort: { title, contact: contact?.name ?? null, when: `${date} ${start}` },
          filters: { status: [status] },
          cells: {
            title,
            contact: contact?.name ?? null,
            when: `${formatWeekday(date)}, ${formatDayAndMonth(date)}, ${start}`,
            place,
            assignee,
            status: (
              <Chip dot tone={tone}>
                {label}
              </Chip>
            ),
          },
          actions: <AppointmentActions {...shared} appointment={appointment} />,
        };
      })}
    />
  );
}

function Upcoming({
  appointments,
  today,
  ...shared
}: ListProps & { appointments: Appointment[]; today: string }) {
  return (
    <SideList
      title="Próximos atendimentos"
      icon={CalendarClock}
      empty="Nada marcado para os próximos 30 dias."
      items={appointments.slice(0, MAX_UPCOMING).map((appointment) => {
        const { id, title, contact, date, start, status } = appointment;
        const { label, tone } = APPOINTMENT_STATUS[status];
        return {
          id,
          content: (
            <AppointmentButton
              {...shared}
              appointment={appointment}
              className="flex w-full items-center gap-3 rounded-lg text-left hover:bg-primaria-claro"
            >
              <span className="w-16 shrink-0 rounded-lg bg-primaria-claro py-1 text-center text-sm font-semibold">
                <span className="block text-xs font-normal">
                  {date === today ? 'Hoje' : formatDayAndMonth(date)}
                </span>
                {start}
              </span>
              <span className="min-w-0 flex-1 text-sm wrap-anywhere">
                <span className="block font-semibold">{contact?.name ?? title}</span>
                {contact && title}
              </span>
              <Chip tone={tone}>{label}</Chip>
            </AppointmentButton>
          ),
        };
      })}
    />
  );
}

/** O que a pessoa precisa resolver: some da lista quando ela diz a situação. */
function Reminders({
  waiting,
  past,
  ...shared
}: ListProps & { waiting: Appointment[]; past: Appointment[] }) {
  const reminders = [
    ...past.map((appointment) => ({ appointment, text: 'Aconteceu?' })),
    ...waiting.map((appointment) => ({ appointment, text: 'Confirmar' })),
  ];
  return (
    <SideList
      title="Lembretes"
      icon={Bell}
      empty="Tudo em dia."
      items={reminders.slice(0, MAX_REMINDERS).map(({ appointment, text }) => {
        const { id, title, contact, date } = appointment;
        return {
          id,
          content: (
            <AppointmentButton
              {...shared}
              appointment={appointment}
              className="flex min-h-9 w-full flex-wrap items-center gap-x-1.5 text-left text-sm wrap-anywhere"
            >
              <span className={linkClass}>{text}</span>
              {contact?.name ?? title}, {formatDayAndMonth(date)}
            </AppointmentButton>
          ),
        };
      })}
    />
  );
}
