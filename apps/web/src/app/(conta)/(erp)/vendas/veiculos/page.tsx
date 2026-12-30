import { Car, Eye } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { STATUS_FILTER, statusOf } from '../../../../../components/filters';
import { ActiveChip, Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { RowLink } from '../../../../../components/row-button';
import { todayInBrazil } from '../../../../../lib/dates';
import { formatQuantity } from '../../../../../lib/quote';
import { type Company, getProducts, getVehicles, type Vehicle } from '../../../../../lib/session';
import {
  dueParts,
  formatKm,
  formatPlate,
  formatUnitCost,
  FUELS,
  wearText,
} from '../../../../../lib/vehicles';
import { requireWorkspace } from '../../../../../lib/workspace';
import { loadPurchaseOptions } from './load-options';
import { RecordLog } from './record-log';
import { AddVehicle, VehicleActions } from './vehicle-forms';

export const metadata: Metadata = { title: 'Veículos' };

export default async function VehiclesPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader icon={Car} title="Veículos" parent={{ label: 'Cadastros' }}>
        Quanto cada veículo custa por km e a hora de trocar o óleo, os pneus e o que mais se gasta.
      </PageHeader>
      <Area capability="FINANCIAL" feature="VEHICLES">
        {(company) => <Vehicles key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Vehicles({ company }: { company: Company }) {
  const [vehicles, products, options] = await Promise.all([
    getVehicles(company.id),
    getProducts(company.id),
    loadPurchaseOptions(company.id),
  ]);
  const [main, ...others] = vehicles.filter(({ archived }) => !archived);
  const active = products.filter(({ archived }) => !archived);
  return (
    <>
      {main && (
        <RecordLog
          companyId={company.id}
          vehicles={[main, ...others]}
          today={todayInBrazil()}
          {...options}
        />
      )}
      <DataTable
        label="Veículos"
        searchLabel="Buscar por nome ou placa"
        title="name"
        columns={[
          { key: 'name', label: 'Nome', sorts: true },
          { key: 'plate', label: 'Placa' },
          { key: 'odometer', label: 'Km atual', sorts: true, numeric: true },
          { key: 'consumption', label: 'Consumo', numeric: true, wide: true },
          { key: 'cost', label: 'Custo por km', sorts: true, numeric: true },
          { key: 'next', label: 'Próxima troca' },
          { key: 'status', label: 'Status' },
        ]}
        filters={[STATUS_FILTER]}
        action={<AddVehicle companyId={company.id} products={active} />}
        empty="Nenhum veículo ainda. Com ele, você sabe quanto custa e quanto sobra em cada km."
        rows={vehicles.map((vehicle) => {
          const { id, name, plate, isMain, archived, odometer, costPerKm } = vehicle;
          const [{ fuel, use }] = vehicle.fuels;
          return {
            id,
            search: [name, plate, plate && formatPlate(plate)].join(' '),
            sort: { name, odometer, cost: costPerKm === null ? null : Number(costPerKm) },
            filters: { status: statusOf(vehicle) },
            cells: {
              name: (
                <span className="inline-flex flex-wrap items-center gap-2">
                  {name}
                  {isMain && <Chip tone="neutral">Principal</Chip>}
                </span>
              ),
              plate: plate && <span className="whitespace-nowrap">{formatPlate(plate)}</span>,
              odometer: formatKm(odometer),
              consumption:
                use.consumption && `${formatQuantity(use.consumption)} km/${FUELS[fuel].label}`,
              cost: costPerKm === null ? 'Falta o combustível' : formatUnitCost(costPerKm),
              next: nextPart(vehicle),
              status: <ActiveChip archived={archived} />,
            },
            actions: (
              <>
                <RowLink
                  icon={Eye}
                  label="Custos, trocas e km"
                  item={`de ${name}`}
                  href={`/vendas/veiculos/${id}`}
                />
                <VehicleActions companyId={company.id} vehicle={vehicle} products={active} />
              </>
            ),
          };
        })}
      />
    </>
  );
}

function nextPart(vehicle: Vehicle) {
  const [due] = dueParts([vehicle]);
  if (due) return <Chip tone="warning">{due.part.name}</Chip>;
  const part = vehicle.parts.toSorted((a, b) => a.remainingKm - b.remainingKm)[0];
  return part ? `${part.name}. ${wearText(part)}` : null;
}
