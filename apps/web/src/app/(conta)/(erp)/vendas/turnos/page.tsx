import {
  CalendarDays,
  Car,
  ChartColumn,
  Eye,
  Fuel,
  Gauge,
  HandCoins,
  PiggyBank,
  Route,
  Target,
  Wallet,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { DayChart } from '../../../../../components/day-chart';
import { GoalSummary } from '../../../../../components/goal-summary';
import { Chip, type Tone } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { Panel } from '../../../../../components/panel';
import { PanelRow } from '../../../../../components/panel-row';
import { ProfitAmount } from '../../../../../components/profit-amount';
import { ProfitPanel } from '../../../../../components/profit-panel';
import { RowLink } from '../../../../../components/row-button';
import { Stats } from '../../../../../components/stats';
import { SummaryList, TotalBox } from '../../../../../components/summary';
import { Toolbar } from '../../../../../components/toolbar';
import { linkClass } from '../../../../../components/ui';
import {
  addDays,
  formatDate,
  formatMonth,
  isMonth,
  timeInBrazil,
  todayInBrazil,
} from '../../../../../lib/dates';
import {
  dayOf,
  dayStatus,
  type DayStatus,
  type DrivingGroup,
  type DrivingTotals,
  groupShifts,
  fuelsOf,
  receivedPerKm,
  splitAmongBills,
  targetGap,
  totalsOf,
  weekOf,
} from '../../../../../lib/driving';
import { formatReais, sumAmounts, toAmount, toCents } from '../../../../../lib/money';
import {
  type Company,
  type DriverGoal,
  type DriverShift,
  getDriverGoal,
  getDriverShifts,
  getMonthlyBills,
  getOwnerRecord,
  getProfitGoal,
  type RecurringTitle,
} from '../../../../../lib/session';
import { shareOf } from '../../../../../lib/table';
import { formatKm, FUELS } from '../../../../../lib/vehicles';
import { requireWorkspace } from '../../../../../lib/workspace';
import { MonthNav } from '../../financeiro/month-nav';
import { type OwnerDefaults, ownerDefaults } from '../../../../../lib/owner-pay';
import { GoalForm } from './goal-form';

export const metadata: Metadata = { title: 'Turnos' };

const PATH = '/vendas/turnos';

export default async function ShiftsPage({ searchParams }: PageProps<'/vendas/turnos'>) {
  await requireWorkspace();
  const { mes } = await searchParams;
  const month = isMonth(mes) ? mes : todayInBrazil().slice(0, 7);
  return (
    <>
      <PageHeader icon={Gauge} title="Turnos" parent={{ href: '/vendas', label: 'Vendas' }}>
        Para quem dirige: quanto entrou, quanto sobrou e o que já dá para pagar. Os turnos e as
        corridas são registrados no{' '}
        <Link href="/app" className={linkClass}>
          app oMotora
        </Link>
        .
      </PageHeader>
      <Area capability="FINANCIAL" feature="DRIVER_SHIFTS">
        {(company) => <Shifts key={company.id} company={company} month={month} />}
      </Area>
    </>
  );
}

const MISSING_FUEL = 'Falta o combustível';
const reaisOr = (value: string | null) => (value === null ? MISSING_FUEL : formatReais(value));

async function Shifts({ company, month }: { company: Company; month: string }) {
  const [found, goal, titles, record, profit] = await Promise.all([
    getDriverShifts(company.id, month),
    getDriverGoal(company.id),
    getMonthlyBills(company.id),
    getOwnerRecord(company.id),
    getProfitGoal(company.id),
  ]);
  if (!goal) return null;
  // A API traz também os turnos de outros meses que ficaram abertos.
  const shifts = found.filter((shift) => dayOf(shift).startsWith(month));
  const open = found.filter(({ status }) => status === 'OPEN');
  const days = groupShifts(shifts, dayOf);
  const total = totalsOf(shifts);
  const perKm = receivedPerKm(shifts.filter(({ status }) => status === 'CLOSED'));
  return (
    <>
      <Toolbar title={formatMonth(month)}>
        <MonthNav path={PATH} month={month} />
      </Toolbar>
      {open.map((shift) => (
        <p key={shift.id} className="rounded-xl bg-alerta-claro px-4 py-3">
          Turno aberto desde {startText(shift)}, com {shift.vehicle.name}. Os números dele ainda vão
          mudar. Para fechar, use o app.
        </p>
      ))}
      {shifts.length > 0 && (
        <>
          <Stats
            items={[
              {
                label: 'Recebido',
                value: formatReais(total.revenue),
                note: count(total.trips, 'corrida', 'corridas'),
                icon: HandCoins,
                tone: 'success',
              },
              {
                label: 'Combustível e desgaste',
                value: reaisOr(total.spent),
                note: total.spent === null ? undefined : shareText(total.spent, total.revenue),
                icon: Fuel,
                tone: 'action',
              },
              {
                label: 'Sobrou',
                value: reaisOr(total.leftover),
                note: `Em ${count(days.length, 'dia', 'dias')} de trabalho`,
                icon: Wallet,
                tone: 'neutral',
              },
              {
                label: 'Km rodados',
                value: formatKm(total.kilometers),
                note: `${formatKm(total.emptyKilometers)} sem passageiro`,
                icon: Route,
                tone: 'warning',
              },
            ]}
          />
          {total.leftover === null && (
            <p className="rounded-xl bg-alerta-claro px-4 py-3">
              Falta o consumo ou o preço do combustível de um veículo, e sem ele não dá para saber
              quanto sobrou. Informe em{' '}
              <Link href="/vendas/veiculos" className={linkClass}>
                Veículos
              </Link>
              . Se o turno já foi fechado, reabra e feche de novo no app.
            </p>
          )}
        </>
      )}
      <PanelRow layout="pair">
        <Panel icon={Target} title="Meta">
          <Goal
            company={company}
            goal={goal}
            hoursPerDay={profit?.hoursPerDay ?? null}
            owner={ownerDefaults(company, record)}
            days={days.length}
            total={shifts.length > 0 ? total : null}
            perKm={perKm}
          />
        </Panel>
        <Panel
          icon={PiggyBank}
          title="Divisão entre as contas"
          link={{ href: '/financeiro/fixas', label: 'Contas fixas' }}
        >
          <Split leftover={total.leftover} titles={titles} />
        </Panel>
      </PanelRow>
      {profit && <ProfitPanel company={company} goal={profit} received={perKm} />}
      {shifts.length > 0 && <Reports shifts={shifts} days={days} goal={goal} />}
      <ShiftList shifts={shifts} month={month} />
    </>
  );
}

const count = (total: number, one: string, many: string) => `${total} ${total === 1 ? one : many}`;

const startText = ({ startedAt }: DriverShift) =>
  `${formatDate(dayOf({ startedAt }))}, às ${timeInBrazil(new Date(startedAt))}`;

const shareText = (part: string, total: string) => {
  const share = shareOf(Number(part), Number(total));
  return share && `${share} do recebido`;
};

interface GoalProps {
  company: Company;
  goal: DriverGoal;
  hoursPerDay: string | null;
  owner: OwnerDefaults | null;
  days: number;
  /** Nulo se não houve turno. */
  total: DrivingTotals | null;
  /** Média já faturada, dos turnos fechados. */
  perKm: string | null;
}

function Goal({ company, goal, hoursPerDay, owner, days, total, perKm }: GoalProps) {
  const { monthlyIncome, monthlyBills, dailyMinimum, dailyTarget } = goal;
  if (monthlyIncome === null || dailyMinimum === null || dailyTarget === null) {
    return (
      <>
        <p>
          Informe o seu salário e em quantos dias trabalha. O sistema calcula os encargos, soma as
          contas fixas e os custos do veículo e mostra quanto faturar em cada dia para pagar tudo.
        </p>
        <GoalForm companyId={company.id} goal={goal} owner={owner} />
      </>
    );
  }
  const target = sumAmounts([monthlyBills, monthlyIncome]);
  return (
    <>
      <GoalSummary goal={goal} hoursPerDay={hoursPerDay} />
      {total && (
        <MonthProgress goal={goal} target={target} total={total} days={days} perKm={perKm} />
      )}
      <GoalForm companyId={company.id} goal={goal} owner={owner} />
    </>
  );
}

interface MonthProgressProps extends Pick<GoalProps, 'goal' | 'days' | 'perKm'> {
  /** O que precisa sobrar no mês. */
  target: string;
  total: DrivingTotals;
}

/** Quanto do mês já foi faturado. Sem os km do dia no cadastro, quanto já sobrou. */
function MonthProgress({ goal, target, total, days, perKm }: MonthProgressProps) {
  const { driving, daysPerMonth } = goal;
  const worked = `em ${days} de ${daysPerMonth} dias de trabalho`;
  if (!driving) {
    return (
      total.leftover !== null && (
        <Progress done={total.leftover} total={target}>
          Já sobrou {shareOf(Math.max(Number(total.leftover), 0), Number(target)) || '100%'} do
          total para pagar no mês, {worked}.
        </Progress>
      )
    );
  }
  const month = toAmount(toCents(driving.revenue) * BigInt(daysPerMonth!));
  return (
    <>
      <Progress done={total.revenue} total={month}>
        Já faturou {formatReais(total.revenue)} de {formatReais(month)}, {worked}.
      </Progress>
      {perKm && <SummaryList items={[['Média por km já faturada', formatReais(perKm)]]} />}
    </>
  );
}

/** Uma barra com o mesmo dito em texto. */
const Progress = ({
  done,
  total,
  children,
}: {
  done: string;
  total: string;
  children: ReactNode;
}) => (
  <div className="flex flex-col gap-1.5">
    <p className="font-medium">{children}</p>
    <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-areia">
      <div
        className="h-full rounded-full bg-grafico-2"
        style={{
          width: `${Number(total) > 0 ? Math.min(Math.max((Number(done) / Number(total)) * 100, 0), 100) : 100}%`,
        }}
      />
    </div>
  </div>
);

/** Quanto do que sobrou fica para cada conta fixa. É só a conta: nada é pago aqui. */
function Split({ leftover, titles }: { leftover: string | null; titles: RecurringTitle[] }) {
  if (leftover === null) return <p>Aparece quando der para saber quanto sobrou.</p>;
  const { bills, total, reserved, missing, rest } = splitAmongBills(leftover, titles);
  if (bills.length === 0) {
    return (
      <p>
        Nenhuma conta fixa de despesa ainda. Com o aluguel, o seguro ou a internet cadastrados, você
        vê quanto do que sobrou guardar para cada um.
      </p>
    );
  }
  return (
    <>
      <p className="text-sm">
        O que sobrou no mês, dividido pelo peso de cada conta. É uma sugestão do quanto guardar:
        nada é pago por aqui, e contas já pagas também entram.
      </p>
      <ul className="flex flex-col gap-4">
        {bills.map(({ id, description, day, amount, reserved, missing }) => (
          <li key={id}>
            <Progress done={reserved} total={amount}>
              <span className="flex flex-wrap justify-between gap-x-4">
                <span className="wrap-anywhere">
                  {description} <span className="text-sm font-normal">(dia {day})</span>
                </span>
                <span>
                  {formatReais(reserved)}{' '}
                  <span className="text-sm font-normal">de {formatReais(amount)}</span>
                </span>
              </span>
            </Progress>
            {Number(missing) > 0 && <p className="text-sm">Faltam {formatReais(missing)}</p>}
          </li>
        ))}
      </ul>
      {Number(missing) > 0 ? (
        <TotalBox label="Falta para as contas" value={formatReais(missing)} />
      ) : (
        <TotalBox label="Sobra para você" value={formatReais(rest)} tone="success" />
      )}
      <p className="text-sm">
        {formatReais(reserved)} de {formatReais(total)} em contas fixas.
      </p>
    </>
  );
}

const DAY_STATUS: Record<DayStatus, { label: string; tone: Tone }> = {
  TARGET: { label: 'Meta batida', tone: 'success' },
  BILLS: { label: 'Pagou as contas do dia', tone: 'neutral' },
  BELOW: { label: 'Abaixo das contas do dia', tone: 'warning' },
};

interface ReportsProps {
  shifts: DriverShift[];
  days: DrivingGroup[];
  goal: DriverGoal;
}

/** Os mesmos turnos por dia, por semana e por veículo. */
function Reports({ shifts, days, goal }: ReportsProps) {
  const { dailyTarget, driving } = goal;
  const weeks = groupShifts(shifts, (shift) => weekOf(dayOf(shift)));
  const names = new Map(shifts.map(({ vehicle }) => [vehicle.id, vehicle.name]));
  const vehicles = groupShifts(shifts, ({ vehicle }) => vehicle.id).sort(
    (a, b) => Number(b.revenue) - Number(a.revenue),
  );
  return (
    <>
      <PanelRow layout="pair">
        <Panel icon={ChartColumn} title="Faturado em cada dia">
          <DayChart
            days={days.map(({ key }) => key)}
            bars={{ label: 'Faturado', values: days.map(({ revenue }) => revenue) }}
            line={
              driving && dailyTarget !== null
                ? { label: 'Meta do dia', value: driving.revenue }
                : undefined
            }
          />
        </Panel>
        <Panel icon={CalendarDays} title="Por semana">
          <GroupTable
            label="Semana"
            groups={weeks}
            nameOf={({ key }) => `${formatDay(key)} a ${formatDay(addDays(key, 6))}`}
          />
          <p className="text-sm">De segunda a domingo, só com os dias deste mês.</p>
        </Panel>
      </PanelRow>
      {vehicles.length > 1 && (
        <Panel icon={Car} title="Por veículo">
          <GroupTable label="Veículo" groups={vehicles} nameOf={({ key }) => names.get(key)!} />
        </Panel>
      )}
      <section aria-labelledby="dias" className="flex flex-col gap-3">
        <h2 id="dias" className="text-xl font-semibold">
          Dia a dia
        </h2>
        {dailyTarget !== null && (
          <p>
            Cada dia é comparado com o que precisava faturar para os km que rodou:{' '}
            {formatReais(dailyTarget)} de contas e salário, mais o combustível e o desgaste. Vale a
            conta de hoje, mesmo que ela fosse outra na época.
          </p>
        )}
        <DataTable
          label="Dia a dia"
          searchLabel="Buscar por data"
          title="day"
          columns={[
            { key: 'day', label: 'Dia', sorts: true },
            { key: 'trips', label: 'Corridas', sorts: true, numeric: true },
            { key: 'kilometers', label: 'Km', sorts: true, numeric: true },
            { key: 'revenue', label: 'Recebido', sorts: true, numeric: true },
            { key: 'spent', label: 'Combustível e desgaste', numeric: true, wide: true },
            { key: 'leftover', label: 'Sobrou', sorts: true, numeric: true },
            { key: 'gap', label: 'Até a meta', numeric: true, wide: true },
            { key: 'status', label: 'Resultado' },
          ]}
          filters={
            dailyTarget === null
              ? []
              : [
                  {
                    key: 'status',
                    label: 'Resultado',
                    all: 'Todos',
                    options: Object.fromEntries(
                      Object.entries(DAY_STATUS).map(([key, { label }]) => [key, label]),
                    ),
                  },
                ]
          }
          empty="Nenhum dia ainda."
          rows={days.toReversed().map((item) => {
            const { key, trips, kilometers, revenue, spent, leftover, open } = item;
            const status = dayStatus(leftover, goal);
            return {
              id: key,
              search: formatDate(key),
              sort: {
                day: key,
                trips,
                kilometers: Number(kilometers),
                revenue: Number(revenue),
                leftover: leftover === null ? null : Number(leftover),
              },
              filters: { status: status ? [status] : [] },
              cells: {
                day: formatDate(key),
                trips,
                kilometers: formatKm(kilometers),
                revenue: formatReais(revenue),
                spent: spent === null ? null : formatReais(spent),
                leftover: reaisOr(leftover),
                gap: status && targetGap(leftover!, dailyTarget!),
                status:
                  open > 0 ? (
                    <Chip tone="warning">Turno aberto</Chip>
                  ) : (
                    status && <Chip tone={DAY_STATUS[status].tone}>{DAY_STATUS[status].label}</Chip>
                  ),
              },
            };
          })}
        />
      </section>
    </>
  );
}

/** "2026-12-07" vira "07/12". */
const formatDay = (day: string) => formatDate(day).slice(0, 5);

interface GroupTableProps {
  label: string;
  groups: DrivingGroup[];
  nameOf: (group: DrivingGroup) => string;
}

const GroupTable = ({ label, groups, nameOf }: GroupTableProps) => (
  <div
    className="overflow-x-auto"
    tabIndex={0}
    role="group"
    aria-label={`Valores por ${label.toLowerCase()}`}
  >
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-areia text-left">
          <th scope="col" className="py-2">
            {label}
          </th>
          {['Dias', 'Recebido', 'Sobrou'].map((name) => (
            <th key={name} scope="col" className="py-2 pl-3 text-right">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {groups.map((group) => (
          <tr key={group.key} className="border-b border-areia">
            <th scope="row" className="py-2 text-left font-normal">
              {nameOf(group)}
            </th>
            <td className="py-2 pl-3 text-right">{group.days}</td>
            <td className="py-2 pl-3 text-right whitespace-nowrap">{formatReais(group.revenue)}</td>
            <td className="py-2 pl-3 text-right whitespace-nowrap">{reaisOr(group.leftover)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const STATUSES = { OPEN: 'Aberto', CLOSED: 'Fechado' };

function ShiftList({ shifts, month }: { shifts: DriverShift[]; month: string }) {
  const vehicles = Object.fromEntries(shifts.map(({ vehicle }) => [vehicle.id, vehicle.name]));
  return (
    <section aria-labelledby="turnos" className="flex flex-col gap-3">
      <h2 id="turnos" className="text-xl font-semibold">
        Turnos do mês
      </h2>
      <DataTable
        label="Turnos do mês"
        searchLabel="Buscar por data ou veículo"
        title="start"
        columns={[
          { key: 'start', label: 'Começo', sorts: true },
          { key: 'vehicle', label: 'Veículo', sorts: true },
          { key: 'trips', label: 'Corridas', numeric: true },
          { key: 'kilometers', label: 'Km', sorts: true, numeric: true },
          { key: 'revenue', label: 'Recebido', sorts: true, numeric: true },
          { key: 'cost', label: 'Custo', numeric: true, wide: true },
          { key: 'profit', label: 'Lucro', sorts: true, numeric: true },
          { key: 'status', label: 'Situação' },
        ]}
        filters={[
          { key: 'vehicle', label: 'Veículo', all: 'Todos', options: vehicles },
          { key: 'status', label: 'Situação', all: 'Todas', options: STATUSES },
        ]}
        empty={`Nenhum turno em ${formatMonth(month)}. Abra o turno e registre as corridas no app oMotora: elas aparecem aqui.`}
        rows={shifts.map((shift) => {
          const { id, vehicle, startedAt, trips, kilometers, revenue, cost, profit, status } =
            shift;
          const start = startText(shift);
          return {
            id,
            search: `${start} ${vehicle.name}`,
            sort: {
              start: startedAt,
              vehicle: vehicle.name,
              kilometers: Number(kilometers),
              revenue: Number(revenue),
              profit: profit === null ? null : Number(profit),
            },
            filters: { vehicle: [vehicle.id], status: [status] },
            cells: {
              start,
              vehicle: [vehicle.name, ...fuelsOf(shift).map((used) => FUELS[used].name)].join(', '),
              trips: trips.length,
              kilometers: formatKm(kilometers),
              revenue: formatReais(revenue),
              cost: cost === null ? null : formatReais(cost),
              profit: profit === null ? MISSING_FUEL : <ProfitAmount value={profit} />,
              status: (
                <Chip dot tone={status === 'OPEN' ? 'warning' : 'success'}>
                  {STATUSES[status]}
                </Chip>
              ),
            },
            actions: (
              <RowLink
                icon={Eye}
                label="Ver corridas"
                item={`do turno de ${start}`}
                href={`${PATH}/${id}`}
              />
            ),
          };
        })}
      />
      <p className="text-sm">
        O lucro desconta também o seguro, o IPVA e os outros custos do ano do veículo. A sobra não
        desconta: ela é o dinheiro que fica para pagar as contas.
      </p>
    </section>
  );
}
