import { HandCoins, IdCard, Repeat } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { ActiveChip, Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { Panel } from '../../../../../components/panel';
import { PanelRow } from '../../../../../components/panel-row';
import { SummaryList, TotalBox } from '../../../../../components/summary';
import { linkClass } from '../../../../../components/ui';
import { agendaPath } from '../../../../../lib/agenda';
import { describeBond, formatRate, monthlyOf } from '../../../../../lib/collaborators';
import { formatDate, todayInBrazil } from '../../../../../lib/dates';
import { isEnabled } from '../../../../../lib/features';
import { formatReais } from '../../../../../lib/money';
import {
  type Commissions,
  type Company,
  type Contact,
  getAccounts,
  getCards,
  getCategories,
  getCollaborators,
  getCommissions,
  getRecurringTitles,
  getTeamCosts,
} from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { RecurringActions } from '../../financeiro/fixas/recurring-actions';
import { ContactActions } from '../../financeiro/clientes/contact-forms';
import { CollaboratorCostPanel } from '../cost-panels';
import { HourlyRatePanel } from './hourly-rate-panel';
import { OwnerPanels } from './owner-panels';
import { AddMonthly, PayCommissions, UndoPayment } from './payment-forms';

export const metadata: Metadata = { title: 'Colaborador' };

export default async function CollaboratorPage({ params }: PageProps<'/colaboradores/[id]'>) {
  const { companies, isOwner, capabilities } = await requireWorkspace();
  if (!isOwner || !capabilities.includes('FINANCIAL')) {
    return <Area capability="FINANCIAL">{() => null}</Area>;
  }
  const { id } = await params;
  const found = await Promise.all(
    companies.map(async (company) => {
      const collaborator = (await getCollaborators(company.id)).find((item) => item.id === id);
      return collaborator ? { company, collaborator } : null;
    }),
  );
  const match = found.find((item) => item !== null);
  if (!match) notFound();
  const { company, collaborator } = match;
  return (
    <>
      <PageHeader
        icon={IdCard}
        title={collaborator.name}
        parent={{ href: '/colaboradores', label: 'Colaboradores' }}
      >
        {[collaborator.specialty, describeBond(collaborator)].filter(Boolean).join(' · ') ||
          'Diga como esta pessoa trabalha com você em “Editar”.'}
      </PageHeader>
      <Details company={company} collaborator={collaborator} />
    </>
  );
}

interface DetailsProps {
  company: Company;
  collaborator: Contact;
}

async function Details({ company, collaborator }: DetailsProps) {
  const [commissions, costs, accounts, cards, categories] = await Promise.all([
    getCommissions(company.id, collaborator.id),
    getTeamCosts(company.id),
    getAccounts(company.id),
    getCards(company.id),
    getCategories(company.id),
  ]);
  const active = <Item extends { archived: boolean }>(items: Item[]) =>
    items.filter(({ archived }) => !archived);
  const purchase = {
    accounts: active(accounts),
    cards: active(cards),
    categories: active(categories),
  };
  const isCost = collaborator.bond === 'EMPLOYEE' || collaborator.bond === 'COMMISSION';
  const hasCommission =
    collaborator.commissionRate !== null ||
    (commissions !== null && commissions.pending.length + commissions.payments.length > 0);
  const isOwner = collaborator.bond === 'OWNER';
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <ActiveChip archived={collaborator.archived} />
        <ContactActions companyId={company.id} contact={collaborator} />
        <Link
          href={`/financeiro/titulos?cadastro=${collaborator.id}`}
          className={`${linkClass} flex min-h-11 items-center`}
        >
          Ver o que está em aberto
        </Link>
      </div>
      {isOwner && <OwnerPanels company={company} accounts={purchase.accounts} />}
      <PanelRow layout="pair">
        {!isOwner && (
          <Monthly company={company} collaborator={collaborator} categories={purchase.categories} />
        )}
        {hasCommission && commissions && (
          <Panel icon={HandCoins} title="Comissão a pagar">
            <Pending
              company={company}
              collaborator={collaborator}
              commissions={commissions}
              purchase={purchase}
            />
          </Panel>
        )}
        {(collaborator.bond === 'COMMISSION' || collaborator.bond === 'SPACE_RENTAL') && (
          <HourlyRatePanel
            company={company}
            collaborator={collaborator}
            year={todayInBrazil().slice(0, 4)}
          />
        )}
        {costs && isCost && (
          <CollaboratorCostPanel costs={costs} collaboratorId={collaborator.id} />
        )}
      </PanelRow>
      {hasCommission && commissions && (
        <>
          <Services commissions={commissions} />
          <Payments company={company} collaborator={collaborator} commissions={commissions} />
        </>
      )}
    </>
  );
}

/** Salário ou aluguel do espaço, como conta fixa do Financeiro. */
async function Monthly({
  company,
  collaborator,
  categories,
}: DetailsProps & Pick<Parameters<typeof AddMonthly>[0], 'categories'>) {
  const items = (await getRecurringTitles(company.id)).filter(
    ({ contact }) => contact?.id === collaborator.id,
  );
  const monthly = monthlyOf(collaborator);
  const isMissing = monthly && !items.some(({ kind }) => kind === monthly.kind);
  return (
    <Panel icon={Repeat} title="Todo mês">
      {items.map((item) => (
        <div key={item.id} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="wrap-anywhere">{item.description}</p>
            <p className="font-semibold">
              {item.kind === 'EXPENSE' ? 'Você paga' : 'Você recebe'} {formatReais(item.amount)}{' '}
              todo dia {Number(item.startDate.slice(8))}
            </p>
          </div>
          <div className="flex gap-2">
            <RecurringActions companyId={company.id} recurring={item} />
          </div>
        </div>
      ))}
      {!monthly && items.length === 0 && (
        <p>
          {collaborator.bond === 'COMMISSION'
            ? 'Quem recebe comissão não tem valor fixo.'
            : 'Diga em “Editar” se a pessoa é CLT, recebe comissão ou aluga um espaço.'}
        </p>
      )}
      {isMissing && !collaborator.archived && (
        <AddMonthly
          companyId={company.id}
          collaboratorId={collaborator.id}
          monthly={monthly}
          categories={categories}
        />
      )}
      {(isMissing || items.length > 0) && (
        <p className="text-sm">
          Cada mês aparece em “A pagar e a receber” 30 dias antes, e você confirma o pagamento lá.
        </p>
      )}
    </Panel>
  );
}

interface CommissionProps extends DetailsProps {
  commissions: Commissions;
}

function Pending({
  company,
  collaborator,
  commissions,
  purchase,
}: CommissionProps & Pick<Parameters<typeof PayCommissions>[0], 'purchase'>) {
  const { pending, total, withoutAmount } = commissions;
  const hasAgenda = isEnabled(company, 'APPOINTMENTS');
  return (
    <>
      {collaborator.commissionRate && (
        <SummaryList
          items={[
            ['Percentual de agora', formatRate(collaborator.commissionRate)],
            ['Serviços a pagar', String(pending.length)],
          ]}
        />
      )}
      <TotalBox label="Falta pagar" value={formatReais(total)} />
      {withoutAmount > 0 && (
        <p className="rounded-xl bg-alerta-claro px-4 py-3">
          {withoutAmount === 1
            ? 'Um serviço atendido está sem valor e ficou fora da soma.'
            : `${withoutAmount} serviços atendidos estão sem valor e ficaram fora da soma.`}{' '}
          {hasAgenda && (
            <Link href={agendaPath(todayInBrazil(), collaborator.id)} className={linkClass}>
              Informar na agenda
            </Link>
          )}
        </p>
      )}
      {Number(total) > 0 && (
        <PayCommissions
          companyId={company.id}
          collaboratorId={collaborator.id}
          appointmentIds={pending.map(({ id }) => id)}
          total={total}
          today={todayInBrazil()}
          purchase={purchase}
        />
      )}
      <p className="text-sm">
        {hasAgenda
          ? 'Entram os serviços da agenda marcados como “Atendido”, com o valor informado.'
          : 'A comissão é calculada pelos serviços da agenda. Ligue a Agenda em Configurações para usar.'}
      </p>
    </>
  );
}

const Services = ({ commissions }: { commissions: Commissions }) => (
  <section aria-labelledby="servicos" className="flex flex-col gap-3">
    <h2 id="servicos" className="text-xl font-semibold">
      Serviços a pagar
    </h2>
    <DataTable
      label="Serviços a pagar"
      searchLabel="Buscar por serviço ou cliente"
      title="title"
      columns={[
        { key: 'title', label: 'Serviço', sorts: true },
        { key: 'date', label: 'Dia', sorts: true },
        { key: 'contact', label: 'Cliente', sorts: true },
        { key: 'amount', label: 'Valor', sorts: true, numeric: true },
        { key: 'rate', label: 'Percentual', numeric: true },
        { key: 'commission', label: 'Comissão', sorts: true, numeric: true },
      ]}
      empty="Nenhuma comissão a pagar."
      rows={commissions.pending.map(({ id, title, date, contact, amount, rate, commission }) => ({
        id,
        search: [title, contact?.name].join(' '),
        sort: {
          ...{ title, date, contact: contact?.name ?? null },
          ...{ amount: Number(amount), commission: Number(commission) },
        },
        filters: {},
        cells: {
          title,
          date: formatDate(date),
          contact: contact?.name ?? null,
          amount: formatReais(amount),
          rate: formatRate(rate),
          commission: formatReais(commission),
        },
      }))}
    />
  </section>
);

const Payments = ({ company, collaborator, commissions }: CommissionProps) => (
  <section aria-labelledby="pagamentos" className="flex flex-col gap-3">
    <h2 id="pagamentos" className="text-xl font-semibold">
      Comissões registradas
    </h2>
    <DataTable
      label="Comissões registradas"
      searchLabel="Buscar por dia"
      title="date"
      columns={[
        { key: 'date', label: 'Registrado em', sorts: true },
        { key: 'services', label: 'Serviços', sorts: true, numeric: true },
        { key: 'amount', label: 'Valor', sorts: true, numeric: true },
        { key: 'status', label: 'Situação' },
      ]}
      empty="Nenhuma comissão registrada ainda."
      rows={commissions.payments.map(({ id, services, amount, expense, createdAt, cancelled }) => {
        const date = formatDate(todayInBrazil(new Date(createdAt)));
        return {
          id,
          search: date,
          sort: { date: createdAt, services, amount: Number(amount) },
          filters: {},
          cells: {
            date,
            services: String(services),
            amount: formatReais(amount),
            status: cancelled ? (
              <Chip tone="neutral">Desfeito</Chip>
            ) : (
              <Chip tone={expense.entryId ? 'success' : 'warning'}>
                {expense.entryId ? 'Pago' : 'A prazo'}
              </Chip>
            ),
          },
          actions: cancelled ? null : (
            <UndoPayment
              companyId={company.id}
              collaboratorId={collaborator.id}
              id={id}
              date={date}
            />
          ),
        };
      })}
    />
  </section>
);
