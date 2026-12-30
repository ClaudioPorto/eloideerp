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
import { Columns } from '../../../../components/columns';
import { DataTable } from '../../../../components/data-table';
import { DateTile } from '../../../../components/date-tile';
import { Chip } from '../../../../components/icon-tile';
import { PageHeader } from '../../../../components/page-header';
import { SideList } from '../../../../components/side-list';
import { Stats } from '../../../../components/stats';
import { Tip } from '../../../../components/tip';
import { Toolbar } from '../../../../components/toolbar';
import { cardClass, linkClass, optionClass, stepClass } from '../../../../components/ui';
import {
  AGENDA_DAYS,
  clashes,
  dayPath,
  agendaPath,
  APPOINTMENT_STATUS,
  formatDayAndMonth,
  formatWeekday,
  toConfirm,
  upcoming,
  whoServes,
  weekOf,
  withoutOutcome,
} from '../../../../lib/agenda';
import { addDays, formatLongDay, isDay, timeInBrazil, todayInBrazil } from '../../../../lib/dates';
import {
  type Appointment,
  type Company,
  getAppointments,
  getContacts,
  getProfessionals,
  type Professional,
} from '../../../../lib/session';
import { shareOf } from '../../../../lib/table';
import { requireWorkspace } from '../../../../lib/workspace';
import { AppointmentActions, AppointmentButton } from './appointment-actions';
import { AddAppointment, type People } from './appointment-form';
import { Board, type BoardColumn, weekColumns } from './board';

export const metadata: Metadata = { title: 'Agenda' };

/** Quantos aparecem ao lado do quadro. */
const MAX_UPCOMING = 5;
const MAX_REMINDERS = 5;

export default async function AgendaPage({ searchParams }: PageProps<'/agenda'>) {
  await requireWorkspace();
  const { semana, dia, profissional } = await searchParams;
  const today = todayInBrazil();
  const byDay = isDay(dia);
  const date = byDay ? dia : isDay(semana) ? semana : today;
  return (
    <>
      <PageHeader icon={CalendarDays} title="Agenda e atendimento">
        Suas visitas e atendimentos da semana. Toque em um deles para confirmar, remarcar ou dizer
        se aconteceu.
      </PageHeader>
      <Area capability="FINANCIAL" feature="APPOINTMENTS">
        {(company) => (
          <Agenda
            key={company.id}
            company={company}
            date={date}
            today={today}
            byDay={byDay}
            professionalId={byDay ? undefined : String(profissional ?? '')}
          />
        )}
      </Area>
    </>
  );
}

interface AgendaProps {
  company: Company;
  /** O dia mostrado ou qualquer um da semana. */
  date: string;
  today: string;
  /** Um dia, com uma coluna por profissional, no lugar da semana. */
  byDay: boolean;
  /** Mostra só a agenda desta pessoa. */
  professionalId: string | undefined;
}

async function Agenda({ company, date, today, byDay, professionalId }: AgendaProps) {
  const days = byDay ? [date] : weekOf(date);
  const [first, last] = [days[0]!, days.at(-1)!];
  const [allAround, allShown, allContacts, everyone] = await Promise.all([
    getAppointments(company.id, addDays(today, -AGENDA_DAYS), addDays(today, AGENDA_DAYS)),
    getAppointments(company.id, first, last),
    getContacts(company.id),
    getProfessionals(company.id),
  ]);
  // Quem não existe não filtra nada.
  const chosen = everyone.find(({ id }) => id === professionalId);
  const ofChosen = (items: Appointment[]) =>
    chosen ? items.filter(({ professional }) => professional?.id === chosen.id) : items;
  const [around, shown] = [ofChosen(allAround), ofChosen(allShown)];
  const professionals = everyone.filter(({ archived }) => !archived);
  const contacts = allContacts.filter(({ archived }) => !archived);
  const active = (items: Appointment[]) => items.filter(({ status }) => status !== 'CANCELLED');
  const waiting = toConfirm(around, today);
  const done = around.filter(({ status }) => status === 'DONE').length;
  const missed = around.filter(({ status }) => status === 'MISSED').length;
  const shared = { companyId: company.id, contacts, professionals };
  const title = byDay ? 'Agenda do dia' : 'Agenda da semana';
  return (
    <Columns
      layout="list"
      aside={
        <>
          <Upcoming
            {...shared}
            appointments={upcoming(around, today, timeInBrazil())}
            today={today}
          />
          <Reminders
            {...shared}
            waiting={waiting}
            past={withoutOutcome(around, today)}
            repeated={clashes(around, today)}
          />
          <Tip>
            Peça a confirmação um dia antes, pelo WhatsApp. Se a pessoa não puder, dá tempo de
            remarcar.
          </Tip>
        </>
      }
    >
      <Toolbar title={chosen ? `${title}, ${chosen.name}` : title}>
        <PeriodNav
          days={days}
          isCurrent={days.includes(today)}
          todayPath={byDay || chosen ? undefined : '/agenda'}
          today={today}
          pathOf={(day) => (byDay ? dayPath(day) : agendaPath(day, chosen?.id))}
        />
        <AddAppointment
          {...shared}
          date={days.includes(today) ? today : first}
          professionalId={chosen && !chosen.archived ? chosen.id : undefined}
        />
      </Toolbar>
      {everyone.length > 0 && (
        <ViewLinks
          professionals={chosen?.archived ? [...professionals, chosen] : professionals}
          date={byDay || !days.includes(today) ? date : today}
          byDay={byDay}
          chosen={chosen}
        />
      )}
      <Stats
        items={[
          {
            label: 'Atendimentos hoje',
            value: String(active(around.filter((item) => item.date === today)).length),
            icon: CalendarCheck,
            tone: 'success',
          },
          {
            label: byDay ? 'Marcados no dia' : 'Marcados na semana',
            value: String(active(shown).length),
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
      <section
        aria-label={byDay ? 'Quadro do dia' : 'Quadro da semana'}
        className={`${cardClass} @container p-4 sm:p-5`}
      >
        <Board
          {...shared}
          columns={byDay ? dayColumns(professionals, shown) : weekColumns(days, today, shown)}
          empty={byDay ? 'Nada marcado neste dia.' : 'Nada marcado nesta semana.'}
          showsWho={!byDay && !chosen}
        />
      </section>
      <AppointmentTable {...shared} appointments={shown} period={byDay ? 'do dia' : 'da semana'} />
    </Columns>
  );
}

/** Uma coluna por profissional ativo e, se houver horários, para quem saiu ou não foi informado. */
function dayColumns(professionals: Professional[], appointments: Appointment[]): BoardColumn[] {
  const columns = new Map<string, { name: string; specialty?: string | null }>(
    professionals.map((professional) => [professional.id, professional]),
  );
  for (const { professional } of appointments) {
    if (professional && !columns.has(professional.id)) columns.set(professional.id, professional);
  }
  if (appointments.some(({ professional }) => !professional)) {
    columns.set('', { name: 'Sem profissional' });
  }
  return [...columns].map(([id, { name, specialty }]) => ({
    key: id,
    label: name,
    heading: (
      <>
        <span className="font-semibold">{name}</span>
        {specialty}
      </>
    ),
    appointments: appointments.filter(({ professional }) => (professional?.id ?? '') === id),
  }));
}

/** Troca entre a semana de todos, o dia lado a lado e a semana de cada um. */
function ViewLinks({
  professionals,
  date,
  byDay,
  chosen,
}: {
  professionals: Professional[];
  date: string;
  byDay: boolean;
  chosen: Professional | undefined;
}) {
  const views = [
    { key: 'todos', label: 'Todos', href: agendaPath(date), isCurrent: !byDay && !chosen },
    { key: 'dia', label: 'Dia por profissional', href: dayPath(date), isCurrent: byDay },
    ...professionals.map(({ id, name }) => ({
      key: id,
      label: name,
      href: agendaPath(date, id),
      isCurrent: chosen?.id === id,
    })),
  ];
  return (
    <nav aria-label="De quem é a agenda?" className="flex flex-wrap gap-2">
      {views.map(({ key, label, href, isCurrent }) => (
        <Link
          key={key}
          href={href}
          aria-current={isCurrent ? 'true' : undefined}
          scroll={false}
          className={`${optionClass} wrap-anywhere`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

interface PeriodNavProps {
  /** Os sete da semana ou só um. */
  days: string[];
  today: string;
  isCurrent: boolean;
  /** Endereço que segue o dia de hoje, se há um. Sem ele, o de `today`. */
  todayPath: string | undefined;
  pathOf: (day: string) => string;
}

function PeriodNav({ days, today, isCurrent, todayPath, pathOf }: PeriodNavProps) {
  const [first, last] = [days[0]!, days.at(-1)!];
  const isWeek = days.length > 1;
  return (
    <nav aria-label={isWeek ? 'Semanas' : 'Dias'} className="flex flex-wrap items-center gap-2">
      <Link
        href={pathOf(addDays(first, -days.length))}
        aria-label={isWeek ? 'Semana anterior' : 'Dia anterior'}
        className={stepClass}
      >
        <ChevronLeft aria-hidden="true" className="size-5" />
      </Link>
      <span className="font-medium">
        {isWeek
          ? `${formatDayAndMonth(first)} a ${formatDayAndMonth(last)} de ${last.slice(0, 4)}`
          : formatLongDay(first)}
      </span>
      <Link
        href={pathOf(addDays(first, days.length))}
        aria-label={isWeek ? 'Próxima semana' : 'Próximo dia'}
        className={stepClass}
      >
        <ChevronRight aria-hidden="true" className="size-5" />
      </Link>
      {!isCurrent && (
        <Link href={todayPath ?? pathOf(today)} className={stepClass}>
          Hoje
        </Link>
      )}
    </nav>
  );
}

function AppointmentTable({
  appointments,
  period,
  ...shared
}: People & { appointments: Appointment[]; period: string }) {
  return (
    <DataTable
      label={`Atendimentos ${period}`}
      searchLabel="Buscar por cliente, serviço, local ou quem atende"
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
      empty="Nenhum atendimento neste período. Use “Novo agendamento” para marcar."
      rows={appointments.map((appointment) => {
        const { id, title, contact, date, start, place, status } = appointment;
        const who = whoServes(appointment);
        const { label, tone } = APPOINTMENT_STATUS[status];
        return {
          id,
          search: [title, contact?.name, place, who].join(' '),
          sort: { title, contact: contact?.name ?? null, when: `${date} ${start}` },
          filters: { status: [status] },
          cells: {
            title,
            contact: contact?.name ?? null,
            when: `${formatWeekday(date)}, ${formatDayAndMonth(date)}, ${start}`,
            place,
            assignee: who,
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
}: People & { appointments: Appointment[]; today: string }) {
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
              <DateTile date={date} />
              <span className="min-w-0 flex-1 text-sm wrap-anywhere">
                <span className="block font-semibold">{contact?.name ?? title}</span>
                {contact && <span className="block">{title}</span>}
                {date === today ? 'Hoje' : formatWeekday(date)}, {start}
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
  repeated,
  ...shared
}: People & Record<'waiting' | 'past' | 'repeated', Appointment[]>) {
  const reminders = [
    ...repeated.map((appointment) => ({
      appointment,
      text: `${appointment.professional!.name} já tem outro horário`,
    })),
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
          id: `${id} ${text}`,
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
