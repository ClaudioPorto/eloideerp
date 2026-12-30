import { Gauge, ReceiptText, Route } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Area } from '../../../../../../components/area';
import { DataTable } from '../../../../../../components/data-table';
import { PageHeader } from '../../../../../../components/page-header';
import { Panel } from '../../../../../../components/panel';
import { PanelRow } from '../../../../../../components/panel-row';
import { SummaryList, TotalBox } from '../../../../../../components/summary';
import { linkClass } from '../../../../../../components/ui';
import { formatDate, timeInBrazil, todayInBrazil } from '../../../../../../lib/dates';
import { dayOf } from '../../../../../../lib/driving';
import { formatReais } from '../../../../../../lib/money';
import { type DriverShift, getDriverShift } from '../../../../../../lib/session';
import { formatKm, formatUnitCost, FUELS } from '../../../../../../lib/vehicles';
import { requireWorkspace } from '../../../../../../lib/workspace';

export const metadata: Metadata = { title: 'Turno' };

export default async function ShiftPage({ params }: PageProps<'/vendas/turnos/[id]'>) {
  const { companies, isOwner, capabilities } = await requireWorkspace();
  if (!isOwner || !capabilities.includes('FINANCIAL')) {
    return <Area capability="FINANCIAL">{() => null}</Area>;
  }
  const { id } = await params;
  const found = await Promise.all(companies.map((company) => getDriverShift(company.id, id)));
  const shift = found.find((item) => item !== null);
  if (!shift) notFound();
  const month = dayOf(shift).slice(0, 7);
  return (
    <>
      <PageHeader
        icon={Gauge}
        title={`Turno de ${formatDate(dayOf(shift))}`}
        parent={{ href: `/vendas/turnos?mes=${month}`, label: 'Turnos' }}
      >
        {[shift.vehicle.name, shift.fuel && FUELS[shift.fuel].name, hours(shift)]
          .filter(Boolean)
          .join(' · ')}
      </PageHeader>
      <PanelRow layout="pair">
        <Panel icon={ReceiptText} title="Resultado">
          <Result shift={shift} />
        </Panel>
        <Panel icon={Route} title="Quilometragem">
          <Mileage shift={shift} />
        </Panel>
      </PanelRow>
      <Trips shift={shift} />
    </>
  );
}

/** A data só aparece quando não é a do começo do turno. */
function clock(instant: string, day: string) {
  const date = todayInBrazil(new Date(instant));
  const time = timeInBrazil(new Date(instant));
  return date === day ? time : `${formatDate(date)}, ${time}`;
}

function hours(shift: DriverShift) {
  const day = dayOf(shift);
  const start = clock(shift.startedAt, day);
  return shift.endedAt === null
    ? `Aberto desde ${start}`
    : `Das ${start} às ${clock(shift.endedAt, day)}`;
}

function Result({ shift }: { shift: DriverShift }) {
  const { status, revenue, cost, costPerKm, profit, leftover, sale } = shift;
  return (
    <>
      {status === 'OPEN' && (
        <p className="rounded-xl bg-alerta-claro px-4 py-3">
          O turno está aberto: os números ainda vão mudar. Para fechar, use o app oMotora.
        </p>
      )}
      <SummaryList
        items={[
          ['Recebido', formatReais(revenue)],
          ...(cost !== null && costPerKm !== null
            ? ([[`Custo dos km, a ${formatUnitCost(costPerKm)} cada`, formatReais(cost)]] as [
                string,
                string,
              ][])
            : []),
          ...(leftover !== null
            ? ([['Sobrou depois do combustível e do desgaste', formatReais(leftover)]] as [
                string,
                string,
              ][])
            : []),
        ]}
      />
      {profit === null ? (
        <p>
          Falta o consumo ou o preço do combustível do veículo. Informe em{' '}
          <Link href={`/vendas/veiculos/${shift.vehicle.id}`} className={linkClass}>
            {shift.vehicle.name}
          </Link>
          .
        </p>
      ) : (
        <TotalBox
          label="Lucro"
          value={formatReais(profit)}
          tone={Number(profit) < 0 ? 'action' : 'success'}
        />
      )}
      {sale && (
        <Link
          href={
            sale.entryId
              ? `/financeiro?mes=${todayInBrazil(new Date(shift.endedAt ?? shift.startedAt)).slice(0, 7)}`
              : '/financeiro/titulos'
          }
          className={`${linkClass} flex min-h-11 items-center self-start`}
        >
          Ver no Financeiro
        </Link>
      )}
    </>
  );
}

const Mileage = ({ shift }: { shift: DriverShift }) => (
  <SummaryList
    items={[
      ['No começo', formatKm(shift.startOdometer)],
      ['No fim', shift.endOdometer === null ? 'Turno aberto' : formatKm(shift.endOdometer)],
      [shift.status === 'OPEN' ? 'Rodou em corridas' : 'Rodou', formatKm(shift.kilometers)],
      ...(shift.emptyKilometers === null
        ? []
        : ([['Sem passageiro', formatKm(shift.emptyKilometers)]] as [string, string][])),
    ]}
  />
);

function Trips({ shift }: { shift: DriverShift }) {
  const day = dayOf(shift);
  return (
    <section aria-labelledby="corridas" className="flex flex-col gap-3">
      <h2 id="corridas" className="text-xl font-semibold">
        Corridas
      </h2>
      <DataTable
        label="Corridas"
        searchLabel="Buscar por hora"
        title="time"
        columns={[
          { key: 'time', label: 'Hora', sorts: true },
          { key: 'kilometers', label: 'Km', sorts: true, numeric: true },
          { key: 'amount', label: 'Valor', sorts: true, numeric: true },
          { key: 'cost', label: 'Custo', numeric: true },
          { key: 'profit', label: 'Lucro', sorts: true, numeric: true },
        ]}
        empty="Nenhuma corrida neste turno."
        rows={shift.trips.map(({ id, occurredAt, kilometers, amount, cost, profit }) => ({
          id,
          search: clock(occurredAt, day),
          sort: {
            time: occurredAt,
            kilometers: Number(kilometers),
            amount: Number(amount),
            profit: profit === null ? null : Number(profit),
          },
          filters: {},
          cells: {
            time: clock(occurredAt, day),
            kilometers: formatKm(kilometers),
            amount: formatReais(amount),
            cost: cost === null ? null : formatReais(cost),
            profit: profit === null ? null : formatReais(profit),
          },
        }))}
      />
      {shift.status === 'CLOSED' && (
        <p className="text-sm">
          O lucro do turno conta também os km sem passageiro, por isso pode ser menor que a soma das
          corridas.
        </p>
      )}
    </section>
  );
}
