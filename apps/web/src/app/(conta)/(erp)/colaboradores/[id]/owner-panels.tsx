import { CalendarDays, HandCoins, Lock } from 'lucide-react';
import Link from 'next/link';
import { NextPayment } from '../../../../../components/available-balance';
import { DataTable } from '../../../../../components/data-table';
import { Chip } from '../../../../../components/icon-tile';
import { Panel } from '../../../../../components/panel';
import { PanelRow } from '../../../../../components/panel-row';
import { SummaryList, TotalBox } from '../../../../../components/summary';
import { linkClass } from '../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../lib/dates';
import { formatReais, sumAmounts } from '../../../../../lib/money';
import { ownerDefaults, RESERVES } from '../../../../../lib/owner-pay';
import { chargeLines } from '../../../../../lib/salary';
import {
  type Account,
  type Company,
  getDriverGoal,
  getOwnerRecord,
  getTitles,
  type OwnerRecord,
} from '../../../../../lib/session';
import { GoalForm } from '../../vendas/turnos/goal-form';
import { ReleaseReserve, UseReserve } from './reserve-forms';

interface OwnerPanelsProps {
  company: Company;
  /** Só as ativas. */
  accounts: Account[];
}

/** O dono do MEI: quanto e quando recebe, cada encargo e o dinheiro reservado para eles. */
export async function OwnerPanels({ company, accounts }: OwnerPanelsProps) {
  const [record, goal, open] = await Promise.all([
    getOwnerRecord(company.id),
    getDriverGoal(company.id),
    getTitles(company.id),
  ]);
  if (!record?.owner || !record.salary || !record.charges || !goal) return null;
  const { owner, salary, charges, payDay, daysPerMonth, salaryTitle } = record;
  const today = todayInBrazil();
  return (
    <>
      <PanelRow layout="pair">
        <Panel icon={CalendarDays} title="Salário">
          <TotalBox label={`Todo dia ${payDay}`} value={formatReais(salary)} tone="success" />
          <p>
            <NextPayment record={record} open={open?.titles ?? []} today={today} />
          </p>
          {salaryTitle && (
            <Link href={`/financeiro/titulos?cadastro=${owner.id}`} className={`${linkClass} py-2`}>
              Registrar o pagamento do salário
            </Link>
          )}
          <p className="text-sm">
            O salário aparece em “A pagar e a receber” 30 dias antes. São {daysPerMonth} dias de
            trabalho por mês.
          </p>
          <GoalForm companyId={company.id} goal={goal} owner={ownerDefaults(company, record)} />
        </Panel>
        <Panel icon={HandCoins} title="Encargos por mês">
          <SummaryList
            items={chargeLines(charges).map(([label, amount]) => [label, formatReais(amount)])}
          />
          <TotalBox
            label="Salário e encargos"
            value={formatReais(sumAmounts([salary, charges.total]))}
          />
          {charges.isDasInBills && (
            <p>O DAS já está nas suas contas fixas. Por isso, ele não entra na reserva.</p>
          )}
          <div className="flex flex-col gap-2 text-sm">
            <p>
              <strong>DAS:</strong> é obrigatório. É a guia que o MEI paga todo mês, e o seu INSS já
              está nela.
            </p>
            <p>
              <strong>13º e férias:</strong> pela lei, o dono do MEI não é empregado dele mesmo. Não
              há FGTS, e ninguém paga estes valores a você. O sistema separa um pouco por mês para
              você ter os dois. É uma estimativa, ainda sem revisão de contador.
            </p>
          </div>
        </Panel>
      </PanelRow>
      <Reserve company={company} record={record} accounts={accounts} today={today} />
    </>
  );
}

function Reserve({
  company,
  record,
  accounts,
  today,
}: OwnerPanelsProps & { record: OwnerRecord; today: string }) {
  const { reserves, reserved, movements } = record;
  return (
    <>
      <Panel icon={Lock} title="Dinheiro reservado">
        <ul className="flex flex-col divide-y divide-areia">
          {reserves
            .filter(
              ({ kind, amount }) =>
                kind !== 'DAS' || !record.charges?.isDasInBills || Number(amount) > 0,
            )
            .map(({ kind, amount }) => (
              <li key={kind} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <div>
                  <p>{RESERVES[kind]}</p>
                  <p className="font-semibold">{formatReais(amount)}</p>
                </div>
                {Number(amount) > 0 && (
                  <div className="flex flex-wrap items-center gap-3">
                    <UseReserve {...{ kind, amount, accounts, today }} companyId={company.id} />
                    <ReleaseReserve {...{ kind, amount, today }} companyId={company.id} />
                  </div>
                )}
              </li>
            ))}
        </ul>
        <TotalBox label="Total reservado" value={formatReais(reserved)} />
        <p className="text-sm">
          Este valor sai do saldo disponível do painel e do fluxo de caixa. O dinheiro continua na
          sua conta: o sistema não bloqueia nada no banco. Se puder, guarde em uma conta separada.
        </p>
      </Panel>
      {movements.length > 0 && (
        <section aria-labelledby="reserva" className="flex flex-col gap-3">
          <h2 id="reserva" className="text-xl font-semibold">
            O que entrou e saiu da reserva
          </h2>
          <DataTable
            label="Movimentos da reserva"
            searchLabel="Buscar por encargo ou dia"
            title="kind"
            columns={[
              { key: 'kind', label: 'Encargo', sorts: true },
              { key: 'date', label: 'Dia', sorts: true },
              { key: 'status', label: 'O que houve' },
              { key: 'amount', label: 'Valor', sorts: true, numeric: true },
            ]}
            empty="Nada foi reservado ainda."
            rows={movements.map(({ id, kind, amount, date, entryId, undone }) => ({
              id,
              search: `${RESERVES[kind]} ${formatDate(date)}`,
              sort: { kind: RESERVES[kind], date, amount: Number(amount) },
              filters: {},
              cells: {
                kind: RESERVES[kind],
                date: formatDate(date),
                status: undone ? (
                  <Chip tone="neutral">Desfeito</Chip>
                ) : Number(amount) > 0 ? (
                  <Chip tone="success">Reservado</Chip>
                ) : (
                  <Chip tone={entryId ? 'action' : 'warning'}>{entryId ? 'Pago' : 'Liberado'}</Chip>
                ),
                amount: formatReais(amount),
              },
            }))}
          />
        </section>
      )}
    </>
  );
}
