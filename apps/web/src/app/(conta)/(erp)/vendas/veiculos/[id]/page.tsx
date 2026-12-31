import { Car } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Area } from '../../../../../../components/area';
import { DataTable } from '../../../../../../components/data-table';
import { Chip } from '../../../../../../components/icon-tile';
import { PageHeader } from '../../../../../../components/page-header';
import { cardClass, cardTitleClass, linkClass } from '../../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../../lib/dates';
import { formatReais, toAmount, toCents } from '../../../../../../lib/money';
import { formatPercent } from '../../../../../../lib/profit';
import { chargeLines, ownerPayOf } from '../../../../../../lib/salary';
import { formatQuantity } from '../../../../../../lib/quote';
import {
  type Company,
  type DriverGoal,
  type FixedCosts,
  getDriverGoal,
  getProducts,
  getProfitGoal,
  getVehicleLogs,
  type Product,
  type ProfitGoal,
  type Vehicle,
  type VehicleLog,
  type VehiclePart,
} from '../../../../../../lib/session';
import { upcomingInstallments } from '../../../../../../lib/vehicle-bills';
import {
  formatKm,
  formatPlate,
  formatUnitCost,
  FUELS,
  isTrip,
  profitOf,
  wearText,
} from '../../../../../../lib/vehicles';
import { findVehicle } from '../find-vehicle';
import { loadPurchaseOptions } from '../load-options';
import { RecordLog } from '../record-log';
import { FixedCostsActions } from './fixed-costs';
import { FuelComparison, fuelSource } from './fuel-comparison';
import { AddPart, CancelLog, PartActions } from './part-forms';

// Título fixo: um que dependesse do veículo sumiria por um instante a cada atualização da tela.
export const metadata: Metadata = { title: 'Veículo' };

export default async function VehiclePage({ params }: PageProps<'/vendas/veiculos/[id]'>) {
  const found = await findVehicle((await params).id);
  if (!found) return <Area capability="FINANCIAL">{() => null}</Area>;
  const { company, vehicle } = found;
  const [products, logs, options, goal, profit] = await Promise.all([
    getProducts(company.id),
    getVehicleLogs(company.id, vehicle.id),
    loadPurchaseOptions(company.id),
    getDriverGoal(company.id),
    getProfitGoal(company.id),
  ]);
  const active = products.filter(({ archived }) => !archived);
  return (
    <>
      <PageHeader
        icon={Car}
        title={vehicle.name}
        parent={{ href: '/vendas/veiculos', label: 'Veículos' }}
      >
        {[vehicle.plate && formatPlate(vehicle.plate), vehicle.isMain && 'Veículo principal']
          .filter(Boolean)
          .join(' · ')}
      </PageHeader>
      {!vehicle.archived && (
        <RecordLog
          companyId={company.id}
          vehicles={[vehicle]}
          today={todayInBrazil()}
          {...options}
        />
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <CostPerKm vehicle={vehicle} trips={active.filter(isTrip)} profit={profit} />
        <Mileage vehicle={vehicle} />
        <FuelComparison vehicle={vehicle} />
        <FixedCostsCard company={company} vehicle={vehicle} goal={goal} />
        <Parts
          company={company}
          vehicle={vehicle}
          products={active.filter((product) => !isTrip(product))}
        />
      </div>
      <History company={company} vehicle={vehicle} logs={logs} />
    </>
  );
}

const rowClass = 'flex justify-between gap-4 py-2';

interface CostPerKmProps {
  vehicle: Vehicle;
  trips: Product[];
  profit: ProfitGoal | null;
}

/** De onde vem o custo de cada km e quanto sobra dele nas viagens. */
function CostPerKm({ vehicle, trips, profit }: CostPerKmProps) {
  const target = profit?.vehicles.find(({ id }) => id === vehicle.id);
  const { costPerKm, variableCostPerKm, fixedCosts, fuels, parts } = vehicle;
  const [{ fuel, use: fuelUse }] = fuels;
  const { consumption, price } = fuelUse;
  const { name, label, one } = FUELS[fuel];
  return (
    <section aria-labelledby="custo" className={`${cardClass} flex min-w-0 flex-col gap-3`}>
      <h2 id="custo" className={cardTitleClass}>
        Custo de cada km
      </h2>
      {costPerKm === null ? (
        <p className="rounded-xl bg-alerta-claro px-4 py-2">
          Falta o combustível. Edite o veículo e diga quantos km ele faz por {one} e o preço do{' '}
          {one}, ou registre os abastecimentos.
        </p>
      ) : (
        <p className="text-3xl font-bold">{formatUnitCost(costPerKm)}</p>
      )}
      <dl className="flex flex-col divide-y divide-areia">
        {variableCostPerKm !== null && (
          <div className={`${rowClass} font-semibold`}>
            <dt>Só quando roda (variável)</dt>
            <dd>{formatUnitCost(variableCostPerKm)}</dd>
          </div>
        )}
        {fuelUse.costPerKm && (
          <div className={rowClass}>
            <dt>
              {fuels.length > 1 ? `${name}, o mais usado` : 'Combustível'}
              {consumption && price && (
                <span className="block text-sm">
                  {formatQuantity(consumption)} km/{label}, a {formatUnitCost(price)} o {one}.{' '}
                  {fuelSource(fuelUse)}
                </span>
              )}
            </dt>
            <dd className="font-medium">{formatUnitCost(fuelUse.costPerKm)}</dd>
          </div>
        )}
        {parts.map((part) => (
          <div key={part.id} className={rowClass}>
            <dt className="wrap-anywhere">{part.name}</dt>
            <dd className="font-medium">{formatUnitCost(part.costPerKm)}</dd>
          </div>
        ))}
        {fixedCosts && (
          <div className={rowClass}>
            <dt>
              <span className="font-semibold">Rodando ou não (fixo)</span>
              <span className="block text-sm">
                {formatReais(fixedCosts.perYear)} por ano, em {formatKm(fixedCosts.kilometers)}.{' '}
                {fixedCosts.isMeasured ? 'Km medidos nos registros.' : 'Km que você informou.'}
              </span>
            </dt>
            <dd className="font-semibold">{formatUnitCost(fixedCosts.costPerKm)}</dd>
          </div>
        )}
      </dl>
      {!fixedCosts && (
        <p className="text-sm">
          Seguro, IPVA e a perda de valor do veículo ainda não entram nesta conta.
        </p>
      )}
      {target?.billsPerKm && (
        <p className="rounded-xl bg-alerta-claro px-4 py-3">
          Para pagar todas as contas do mês, com as da empresa, fature{' '}
          <strong>{formatReais(target.billsPerKm)} por km</strong>.
          {!profit?.isSalaryInVehicle &&
            !profit?.companyCosts.salary &&
            ' O seu salário ainda não está nessa conta: informe em Empresa.'}
        </p>
      )}
      {target?.pricePerKm && target.costPerKm && profit?.profitPercent && (
        <p className="rounded-xl bg-acao-claro px-4 py-3">
          Objetivo: <strong>{formatReais(target.pricePerKm)} por km</strong>. É o custo de tudo, com
          as contas da empresa ({formatUnitCost(target.costPerKm)}), mais{' '}
          {formatPercent(profit.profitPercent)} de lucro.{' '}
          <Link href="/empresa" className={linkClass}>
            Ver a conta
          </Link>
        </p>
      )}
      {costPerKm !== null &&
        trips.map(
          ({ id, name, price }) =>
            price && (
              <p key={id} className="rounded-xl bg-primaria-claro px-4 py-3 wrap-anywhere">
                {name}, a {formatReais(price)} por km: sobram{' '}
                <strong>{formatUnitCost(profitOf(price, costPerKm))}</strong> em cada km, depois do
                custo do veículo.
              </p>
            ),
        )}
    </section>
  );
}

/** Seguro, IPVA e desvalorização, por ano. */
function FixedCostsCard({
  company,
  vehicle,
  goal,
}: {
  company: Company;
  vehicle: Vehicle;
  goal: DriverGoal | null;
}) {
  const costs = vehicle.fixedCosts;
  const salary = costs?.salary;
  const rows = costs && [
    ...(salary
      ? [['Salário', salary.salary] as const, ...chargeLines(salary)].map(([label, amount]) => ({
          label: `${label.replace(', por mês', '')} (${formatReais(amount)} por mês)`,
          amount: toAmount(toCents(amount) * 12n),
        }))
      : []),
    ...costs.extras.map((extra) => ({
      label:
        extra.period === 'MONTH'
          ? `${extra.name} (${formatReais(extra.amount)} por mês)`
          : extra.name,
      amount: extra.perYear,
      detail: extra.period === 'MONTH' && <BillDetail extra={extra} />,
    })),
    { label: 'Seguro', amount: costs.insurance },
    { label: 'IPVA', amount: costs.vehicleTax },
    { label: 'Licenciamento', amount: costs.licensing },
    { label: 'Outros', amount: costs.otherYearly },
    { label: 'Desvalorização', amount: costs.countsDepreciation ? costs.yearlyDepreciation : null },
  ];
  return (
    <section
      aria-labelledby="ano"
      className={`${cardClass} flex min-w-0 flex-col gap-3 lg:col-span-2`}
    >
      <h2 id="ano" className={cardTitleClass}>
        Custos do ano
      </h2>
      <p className="text-sm">
        Servem para calcular o custo de cada km e a meta do dia. As contas de todo mês aparecem
        sozinhas em{' '}
        <Link href="/financeiro/titulos" className={linkClass}>
          A pagar e a receber
        </Link>
        . Quando pagar o seguro ou o IPVA, registre a saída no Financeiro. A desvalorização é a
        perda de valor do veículo, não um pagamento.
      </p>
      {rows && (
        <dl className="flex flex-col divide-y divide-areia">
          {rows.map(
            ({ label, amount, detail }: CostRow, index) =>
              amount !== null && (
                <div key={index} className={rowClass}>
                  <dt className="min-w-0 wrap-anywhere">
                    {label}
                    {detail}
                  </dt>
                  <dd className="font-medium">{formatReais(amount)}</dd>
                </div>
              ),
          )}
          <div className={`${rowClass} font-semibold`}>
            <dt>Total por ano</dt>
            <dd>{formatReais(costs.perYear)}</dd>
          </div>
        </dl>
      )}
      {costs?.yearlyDepreciation && !costs.countsDepreciation && (
        <p className="text-sm">
          O veículo perde {formatReais(costs.yearlyDepreciation)} de valor por ano. Essa perda não
          entra no total enquanto houver parcelas a pagar, para não contar o preço do veículo duas
          vezes.
        </p>
      )}
      {!vehicle.archived && (
        <FixedCostsActions
          companyId={company.id}
          vehicle={vehicle}
          pay={ownerPayOf(goal)}
          daysPerMonth={goal?.daysPerMonth ?? null}
        />
      )}
    </section>
  );
}

interface CostRow {
  label: string;
  amount: string | null;
  detail?: ReactNode;
}

interface BillDetailProps {
  extra: FixedCosts['extras'][number];
}

/** Quando vence, em que parcela está e o que ainda falta. */
function BillDetail({ extra }: BillDetailProps) {
  const { amount, bill } = extra;
  if (!bill) {
    return (
      <span className="block text-sm">
        Ainda não é uma conta fixa. Edite e informe o vencimento para ela aparecer todo mês.
      </span>
    );
  }
  const { installments, nextDueDate } = bill;
  const left = installments ? upcomingInstallments(nextDueDate, installments) : [];
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p>
        Vence em {formatDate(nextDueDate)}.{' '}
        {installments
          ? `Parcela ${left[0]!.number} de ${installments.total}, a última em ${formatDate(left.at(-1)!.dueDate)}.`
          : 'Repete todo mês, sem data para acabar.'}
      </p>
      {installments && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-medium text-acao">
            {left.length === 1
              ? 'Ver a parcela que falta'
              : `Ver as ${left.length} parcelas que faltam`}
          </summary>
          <ol className="grid max-h-72 gap-x-6 overflow-y-auto sm:grid-cols-2" tabIndex={0}>
            {left.map(({ number, dueDate }) => (
              <li key={number} className="flex justify-between gap-3 py-1">
                <span>
                  {number} de {installments.total}, em {formatDate(dueDate)}
                </span>
                <span>{formatReais(amount)}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

function Mileage({ vehicle }: { vehicle: Vehicle }) {
  const { odometer, lastReading, since, kilometers, soldKilometers } = vehicle;
  return (
    <section aria-labelledby="km" className={`${cardClass} flex min-w-0 flex-col gap-3`}>
      <h2 id="km" className={cardTitleClass}>
        Quilometragem
      </h2>
      <p className="text-3xl font-bold">{formatKm(odometer)}</p>
      <p className="text-sm">
        Último km anotado: {formatKm(lastReading.odometer)}, em {formatDate(lastReading.date)}.
        {odometer > lastReading.odometer && ' As viagens vendidas depois já estão somadas.'}
      </p>
      <dl className="flex flex-col divide-y divide-areia">
        <div className={rowClass}>
          <dt>Rodou desde {formatDate(since)}</dt>
          <dd className="font-medium">{formatKm(kilometers)}</dd>
        </div>
        <div className={rowClass}>
          <dt>Em viagens vendidas</dt>
          <dd className="font-medium">{formatKm(soldKilometers)}</dd>
        </div>
        <div className={rowClass}>
          <dt>Sem venda</dt>
          <dd className="font-medium">{formatKm(kilometers - soldKilometers)}</dd>
        </div>
      </dl>
    </section>
  );
}

const STATUS = { OK: null, SOON: 'Está perto', DUE: 'Trocar' } as const;

interface PartsProps {
  company: Company;
  vehicle: Vehicle;
  products: Product[];
}

function Parts({ company, vehicle, products }: PartsProps) {
  const actions = { companyId: company.id, vehicle, products };
  return (
    <section
      aria-labelledby="itens"
      className={`${cardClass} flex min-w-0 flex-col items-start gap-3 lg:col-span-2`}
    >
      <h2 id="itens" className={cardTitleClass}>
        O que se gasta com os km
      </h2>
      {vehicle.parts.length === 0 && (
        <p>
          Adicione a troca de óleo, os pneus e o que mais tem hora de trocar. O valor dividido pelos
          km que dura entra no custo de cada km, e o sistema avisa a hora da troca.
        </p>
      )}
      <ul className="grid w-full gap-3 lg:grid-cols-2">
        {vehicle.parts.map((part) => (
          <li
            key={part.id}
            className="flex min-w-0 flex-col gap-2 rounded-xl border border-areia p-4 wrap-anywhere"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">{part.name}</h3>
              {STATUS[part.status] && <Chip tone="warning">{STATUS[part.status]!}</Chip>}
            </div>
            <Wear part={part} />
            <p className="text-sm">
              {part.quantity === '1' ? '' : `${formatQuantity(part.quantity)} × `}
              {formatReais(part.unitCost)}
              {part.isCostFromProduct && ` (custo de ${part.product?.name})`}, a cada{' '}
              {formatKm(part.lifespanKm)}. Última troca com {formatKm(part.installedAtKm)}.
            </p>
            <PartActions part={part} {...actions} />
          </li>
        ))}
      </ul>
      {!vehicle.archived && <AddPart {...actions} />}
    </section>
  );
}

/** Quanto da duração já foi usado, com o que falta por escrito. */
function Wear({ part }: { part: VehiclePart }) {
  const used = Math.min(Math.max(1 - part.remainingKm / part.lifespanKm, 0), 1);
  return (
    <div className="flex flex-col gap-1">
      <p className="font-medium">{wearText(part)}</p>
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-primaria-claro">
        <div
          className={`h-full rounded-full ${part.status === 'OK' ? 'bg-primaria' : 'bg-alerta'}`}
          style={{ width: `${used * 100}%` }}
        />
      </div>
    </div>
  );
}

const KINDS: Record<VehicleLog['kind'], string> = {
  REFUEL: 'Abastecimento',
  REPLACEMENT: 'Troca',
  READING: 'Só o km',
};

interface HistoryProps {
  company: Company;
  vehicle: Vehicle;
  logs: VehicleLog[];
}

function History({ company, vehicle, logs }: HistoryProps) {
  return (
    <section aria-labelledby="historico" className="flex flex-col gap-3">
      <h2 id="historico" className="text-xl font-semibold">
        Abastecimentos, trocas e km
      </h2>
      <DataTable
        label="Abastecimentos, trocas e km"
        searchLabel="Buscar por item ou data"
        title="what"
        columns={[
          { key: 'what', label: 'O que foi', sorts: true },
          { key: 'date', label: 'Data', sorts: true },
          { key: 'odometer', label: 'Km', sorts: true, numeric: true },
          { key: 'liters', label: 'Quantidade', numeric: true },
          { key: 'amount', label: 'Valor', sorts: true, numeric: true },
        ]}
        filters={[{ key: 'kind', label: 'Tipo', all: 'Todos', options: KINDS }]}
        empty="Nada registrado ainda."
        rows={logs.map((log) => {
          const { id, kind, date, odometer, fuel, liters, amount, part } = log;
          const detail = part?.name ?? (fuel && FUELS[fuel].name);
          const what = detail ? `${KINDS[kind]}: ${detail}` : KINDS[kind];
          return {
            id,
            search: `${what} ${formatDate(date)} ${odometer}`,
            sort: { what, date, odometer, amount: amount === null ? null : Number(amount) },
            filters: { kind: [kind] },
            cells: {
              what,
              date: formatDate(date),
              odometer: formatKm(odometer),
              liters:
                liters && `${formatQuantity(liters)} ${FUELS[fuel ?? vehicle.fuels[0].fuel].label}`,
              amount: amount && formatReais(amount),
            },
            actions: logs.length > 1 && (
              <CancelLog
                companyId={company.id}
                vehicleId={vehicle.id}
                log={log}
                item={`${what} de ${formatDate(date)}`}
              />
            ),
          };
        })}
      />
    </section>
  );
}
