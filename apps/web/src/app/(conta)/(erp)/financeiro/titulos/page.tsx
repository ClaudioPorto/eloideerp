import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  ChartColumn,
  Clock,
  HandCoins,
  Landmark,
  Wallet,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { Columns } from '../../../../../components/columns';
import { DataTable, type Row } from '../../../../../components/data-table';
import { DateTile } from '../../../../../components/date-tile';
import { Details } from '../../../../../components/details';
import { Chip } from '../../../../../components/icon-tile';
import { MonthChart } from '../../../../../components/month-chart';
import { PageHeader } from '../../../../../components/page-header';
import { Panel } from '../../../../../components/panel';
import { Ranking } from '../../../../../components/ranking';
import { Stats } from '../../../../../components/stats';
import { Tip } from '../../../../../components/tip';
import { Toolbar } from '../../../../../components/toolbar';
import { rowActionClass, secondaryButtonClass } from '../../../../../components/ui';
import { type CategoryFilter, categoryFilter } from '../../../../../lib/categories';
import { formatDate, formatMonth, isMonth, todayInBrazil } from '../../../../../lib/dates';
import { countByKind, openByMonth } from '../../../../../lib/due';
import { foldInvoices, type Invoice, isInvoice } from '../../../../../lib/invoices';
import { formatReais, sumAmounts } from '../../../../../lib/money';
import { availableOf } from '../../../../../lib/owner-pay';
import { FORECAST_DAYS, forecastCash } from '../../../../../lib/panel';
import {
  type AccountBalance,
  type Company,
  getAccounts,
  getCards,
  getCashFlow,
  getCategories,
  getCollaborators,
  getContacts,
  getOwnerRecord,
  getTitles,
  type Settlement,
  type Title,
} from '../../../../../lib/session';
import { shareOf } from '../../../../../lib/table';
import { requireWorkspace } from '../../../../../lib/workspace';
import { AddMovement } from '../add-movement';
import { EditTitle, type Registry } from '../edit-record';
import { KindChip, Note, TITLE_KINDS } from '../labels';
import { MonthNav } from '../month-nav';
import { ReverseMovement } from '../reverse-movement';
import { CancelInstallments, CancelTitle, ChangeAmount, SettleTitle } from './title-forms';

export const metadata: Metadata = { title: 'A pagar e a receber' };

const PATH = '/financeiro/titulos';

export default async function TitlesPage({ searchParams }: PageProps<'/financeiro/titulos'>) {
  await requireWorkspace();
  const { mes, cadastro } = await searchParams;
  const month = isMonth(mes) ? mes : undefined;
  return (
    <>
      <PageHeader
        icon={HandCoins}
        title="A pagar e a receber"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      >
        O que você ainda vai pagar ou receber, com a data de cada vencimento.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => (
          <Titles key={company.id} company={company} month={month} contactId={cadastro} />
        )}
      </Area>
    </>
  );
}

interface TitlesProps {
  company: Company;
  month: string | undefined;
  contactId: string | string[] | undefined;
}

async function Titles({ company, month: requestedMonth, contactId }: TitlesProps) {
  const [contacts, collaborators] = await Promise.all([
    getContacts(company.id),
    getCollaborators(company.id),
  ]);
  const contact = [...contacts, ...collaborators].find(({ id }) => id === contactId);
  // Os de uma pessoa do cadastro aparecem só em aberto, de todos os meses.
  const month = contact ? undefined : requestedMonth;
  const filter = { ...(month && { month }), ...(contact && { contactId: contact.id }) };
  // A lateral mostra sempre o que está em aberto, de todos.
  const allOpen = getTitles(company.id);
  const today = todayInBrazil();
  const [accounts, cards, categories, open, data, cashFlow, record] = await Promise.all([
    getAccounts(company.id),
    getCards(company.id),
    getCategories(company.id),
    allOpen,
    month || contact ? getTitles(company.id, filter) : allOpen,
    getCashFlow(company.id, today.slice(0, 7)),
    getOwnerRecord(company.id),
  ]);
  const activeAccounts = accounts.filter(({ archived }) => !archived);
  const activeCategories = categories.filter(({ archived }) => !archived);
  const { receivable = '0.00', payable = '0.00', titles = [] } = data ?? {};
  const byCategory = categoryFilter(
    categories,
    titles.map(({ category }) => category),
  );
  const activeContacts = contacts.filter(({ archived }) => !archived);
  const registry = {
    companyId: company.id,
    accounts: activeAccounts,
    categories: activeCategories,
    contacts: activeContacts,
    today,
  };

  const items = foldInvoices(titles);
  const unpaid = items.filter(({ openAmount }) => Number(openAmount) > 0);
  const dueToday = unpaid.filter(({ dueDate }) => dueDate === today);
  /** "R$ 640,00 em atraso". */
  const lateNote = (wanted: Title['kind']) => {
    const late = unpaid.filter(({ kind, dueDate }) => kind === wanted && dueDate < today);
    const total = sumAmounts(late.map(({ openAmount }) => openAmount));
    return late.length > 0 ? `${formatReais(total)} em atraso` : 'Nada em atraso';
  };
  const available = availableOf(cashFlow?.total.closing ?? '0.00', record);
  const forecast = open && forecastCash(open.titles, available, today, record?.nextReserve);

  return (
    <Columns
      layout="list"
      aside={
        <Upcoming titles={open?.titles ?? []} accounts={cashFlow?.accounts ?? []} today={today} />
      }
    >
      <Toolbar
        title={
          month
            ? `Vencimentos de ${formatMonth(month)}`
            : contact
              ? `Em aberto com ${contact.name}`
              : 'Em aberto'
        }
      >
        {month && <MonthNav path={PATH} month={month} />}
        <Link
          href={month || contact ? PATH : `${PATH}?mes=${today.slice(0, 7)}`}
          className={secondaryButtonClass}
        >
          {month ? 'Ver só os em aberto' : contact ? 'Ver de todos' : 'Ver por mês'}
        </Link>
        <AddMovement
          key={contact?.id}
          companyId={company.id}
          accounts={activeAccounts}
          cards={cards.filter(({ archived }) => !archived)}
          categories={activeCategories}
          contacts={activeContacts}
          contactId={contact?.id}
          start="later"
          today={today}
        />
      </Toolbar>
      <Stats
        items={[
          {
            label: 'Falta receber',
            value: formatReais(receivable),
            note: lateNote('INCOME'),
            icon: ArrowUpRight,
            tone: 'success',
          },
          {
            label: 'Falta pagar',
            value: formatReais(payable),
            note: lateNote('EXPENSE'),
            icon: ArrowDownRight,
            tone: 'action',
          },
          {
            label: 'Vence hoje',
            value: formatReais(sumAmounts(dueToday.map(({ openAmount }) => openAmount))),
            note: countByKind(dueToday) ?? 'Nenhuma conta',
            icon: Clock,
            tone: 'warning',
          },
          {
            label: `Saldo previsto em ${FORECAST_DAYS} dias`,
            value: formatReais(forecast?.projected ?? '0.00'),
            note: `Disponível hoje: ${formatReais(available)}`,
            icon: Wallet,
            tone: 'neutral',
          },
        ]}
      />
      <DataTable
        // Outra consulta começa sem a busca da anterior.
        key={month ?? contact?.id ?? 'abertos'}
        label="A pagar e a receber"
        searchLabel="Buscar por descrição, nome, categoria ou valor"
        title="description"
        columns={[
          { key: 'dueDate', label: 'Vencimento', sorts: true },
          { key: 'description', label: 'Descrição', sorts: true },
          { key: 'kind', label: 'Tipo', sorts: true },
          { key: 'category', label: 'Categoria', sorts: true, wide: true },
          { key: 'contact', label: 'Cliente ou fornecedor', sorts: true },
          { key: 'amount', label: 'Valor', sorts: true, numeric: true },
          { key: 'situation', label: 'Situação', sorts: true },
        ]}
        filters={[
          { key: 'kind', label: 'Tipo', all: 'Todos', options: TITLE_KINDS },
          { key: 'situation', label: 'Situação', all: 'Todas', options: SITUATIONS },
          {
            key: 'category',
            label: 'Categoria',
            all: 'Todas',
            options: byCategory.options,
          },
        ]}
        empty={month ? 'Nenhum vencimento neste mês.' : 'Nada em aberto.'}
        rows={items.map((item) =>
          isInvoice(item)
            ? invoiceRow(item, today, byCategory)
            : titleRow(registry, item, byCategory),
        )}
      />
    </Columns>
  );
}

const MAX_UPCOMING = 5;
const CHART_MONTHS = 4;

interface UpcomingProps {
  /** Tudo o que está em aberto. */
  titles: Title[];
  /** Com o que cada conta pagou neste mês. */
  accounts: AccountBalance[];
  today: string;
}

/** O que vence a partir de hoje, um a um e somado por mês, e de onde saíram os pagamentos. */
function Upcoming({ titles, accounts, today }: UpcomingProps) {
  const items = foldInvoices(titles)
    .filter(({ dueDate }) => dueDate >= today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const paid = accounts
    .filter(({ expense }) => Number(expense) > 0)
    .sort((a, b) => Number(b.expense) - Number(a.expense));
  const paidTotal = paid.reduce((total, { expense }) => total + Number(expense), 0);
  const byMonth = openByMonth(items, today.slice(0, 7), CHART_MONTHS);
  return (
    <>
      <Panel icon={CalendarDays} title="Próximos vencimentos">
        {items.length > 0 ? (
          <ul className="flex flex-col divide-y divide-areia">
            {items.slice(0, MAX_UPCOMING).map(({ id, kind, description, openAmount, dueDate }) => (
              <li key={id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <DateTile date={dueDate} />
                <div className="min-w-0 flex-1 wrap-anywhere">
                  <p className="text-sm">{description}</p>
                  <p className="font-semibold">{formatReais(openAmount)}</p>
                </div>
                <KindChip kind={kind}>{TITLE_KINDS[kind]}</KindChip>
              </li>
            ))}
          </ul>
        ) : (
          <p>Nada a vencer.</p>
        )}
        {items.length > MAX_UPCOMING && <p>E mais {items.length - MAX_UPCOMING}.</p>}
      </Panel>
      {items.length > 0 && (
        <Panel icon={ChartColumn} title="A vencer por mês">
          <MonthChart
            months={byMonth.map(({ month }) => month)}
            series={[
              { label: 'A receber', values: byMonth.map(({ income }) => income) },
              { label: 'A pagar', values: byMonth.map(({ expense }) => expense) },
            ]}
          />
        </Panel>
      )}
      {paid.length > 1 && (
        <Panel icon={Landmark} title="Pagamentos do mês por conta">
          <Ranking
            items={paid.map(({ id, name, expense }) => ({
              id,
              name,
              note: shareOf(Number(expense), paidTotal),
              value: formatReais(expense),
              size: Number(expense),
            }))}
          />
        </Panel>
      )}
      <Tip>
        Marque como pago ou recebido no mesmo dia. Assim, o saldo do caixa e dos bancos fica sempre
        certo.
      </Tip>
    </>
  );
}

const SITUATIONS = {
  vencido: 'Vencido',
  aberto: 'A vencer',
  quitado: 'Quitado',
  cancelado: 'Cancelado',
};
type Situation = keyof typeof SITUATIONS;

const SITUATION_TONES = {
  vencido: 'action',
  aberto: 'warning',
  quitado: 'success',
  cancelado: 'neutral',
} as const;

const SituationChip = ({ situation }: { situation: Situation }) => (
  <Chip dot tone={SITUATION_TONES[situation]}>
    {SITUATIONS[situation]}
  </Chip>
);

/** As compras no cartão aparecem juntas, como na fatura do banco. */
function invoiceRow(invoice: Invoice, today: string, byCategory: CategoryFilter): Row {
  const { id, description, dueDate, amount, openAmount, purchases } = invoice;
  const paid = Number(openAmount) === 0;
  const situation = paid ? 'quitado' : dueDate < today ? 'vencido' : 'aberto';
  return {
    id,
    search: [
      description,
      formatReais(amount),
      ...purchases.flatMap((item) => [
        item.description,
        byCategory.pathOf(item.category),
        item.contact?.name,
      ]),
    ].join(' '),
    sort: {
      dueDate,
      description,
      kind: TITLE_KINDS.EXPENSE,
      amount: Number(amount),
      situation: SITUATIONS[situation],
    },
    filters: {
      kind: ['EXPENSE'],
      situation: [situation],
      category: purchases.flatMap(({ category }) => byCategory.lineageOf(category.id)),
    },
    cells: {
      dueDate: formatDate(dueDate),
      description: (
        <>
          {description}
          <Note>{`${purchases.length} ${purchases.length === 1 ? 'compra' : 'compras'} no cartão`}</Note>
        </>
      ),
      kind: <KindChip kind="EXPENSE">{TITLE_KINDS.EXPENSE}</KindChip>,
      amount: <span className="font-semibold">{formatReais(amount)}</span>,
      situation: <SituationChip situation={situation} />,
    },
    actions: !paid && (
      <Link
        href="/financeiro/cartoes"
        aria-label={`Ver e pagar ${description} de ${formatDate(dueDate)}`}
        className={rowActionClass}
      >
        Ver e pagar
      </Link>
    ),
  };
}

function situationOf({ status, dueDate }: Title, today: string): Situation {
  if (status !== 'OPEN') return status === 'SETTLED' ? 'quitado' : 'cancelado';
  return dueDate < today ? 'vencido' : 'aberto';
}

function titleRow(registry: Registry, title: Title, byCategory: CategoryFilter): Row {
  const { id, kind, status, amount, openAmount, description, category, contact, dueDate } = title;
  const { settlements, cancellation } = title;
  const situation = situationOf(title, registry.today);
  const hasPayments = settlements.some(({ reversal }) => !reversal);
  return {
    id,
    search: [description, byCategory.pathOf(category), contact?.name, formatReais(amount)].join(
      ' ',
    ),
    sort: {
      dueDate,
      description,
      kind: TITLE_KINDS[kind],
      category: category.name,
      contact: contact?.name ?? null,
      amount: Number(amount),
      situation: SITUATIONS[situation],
    },
    filters: { kind: [kind], situation: [situation], category: byCategory.lineageOf(category.id) },
    cells: {
      dueDate: formatDate(dueDate),
      description: (
        <>
          {description}
          {title.recurringTitleId && <Note>Todo mês</Note>}
          {cancellation && <Note>{`Motivo: ${cancellation.reason}`}</Note>}
        </>
      ),
      kind: <KindChip kind={kind}>{TITLE_KINDS[kind]}</KindChip>,
      category: category.name,
      contact: contact?.name ?? null,
      amount: (
        <>
          <span className={status === 'CANCELLED' ? 'line-through' : 'font-semibold'}>
            {formatReais(amount)}
          </span>
          {status === 'OPEN' && hasPayments && <Note>{`Falta ${formatReais(openAmount)}`}</Note>}
        </>
      ),
      situation: <SituationChip situation={situation} />,
    },
    actions: <TitleActions registry={registry} title={title} hasPayments={hasPayments} />,
  };
}

interface TitleActionsProps {
  registry: Registry;
  title: Title;
  /** Se há pagamento que não foi estornado. */
  hasPayments: boolean;
}

function TitleActions({ registry, title, hasPayments }: TitleActionsProps) {
  const { companyId, accounts, today } = registry;
  const { status, description, settlements, installmentPlanId } = title;
  const isOpen = status === 'OPEN';
  return (
    <>
      {isOpen &&
        (accounts.length > 0 ? (
          <SettleTitle companyId={companyId} title={title} accounts={accounts} today={today} />
        ) : (
          <Link href="/financeiro/cadastros" className={rowActionClass}>
            Cadastrar caixa ou banco
          </Link>
        ))}
      {settlements.length > 0 && (
        <Details label="Ver os pagamentos" item={`de ${description}`}>
          <ul className="flex flex-col divide-y divide-areia">
            {settlements.map((settlement) => (
              <SettlementItem
                key={settlement.id}
                companyId={companyId}
                title={title}
                settlement={settlement}
              />
            ))}
          </ul>
        </Details>
      )}
      {status !== 'CANCELLED' && <EditTitle registry={registry} title={title} />}
      {isOpen && !hasPayments && (
        <>
          {!installmentPlanId && <ChangeAmount companyId={companyId} title={title} />}
          <CancelTitle companyId={companyId} title={title} />
          {installmentPlanId && (
            <CancelInstallments companyId={companyId} title={title} planId={installmentPlanId} />
          )}
        </>
      )}
    </>
  );
}

interface SettlementItemProps {
  companyId: string;
  title: Title;
  settlement: Settlement;
}

function SettlementItem({ companyId, title, settlement }: SettlementItemProps) {
  const { id, amount, lateFee, discount, paymentDate, account, reversal } = settlement;
  const paid = title.kind === 'EXPENSE' ? 'pagos' : 'recebidos';
  const summary = `${formatReais(amount)} ${paid} em ${formatDate(paymentDate)}`;
  return (
    <li className="flex items-center justify-between gap-4 py-2 wrap-anywhere">
      <div className="min-w-0">
        <p>
          {summary}, na conta {account.name}
        </p>
        {Number(lateFee) > 0 && <p>Inclui {formatReais(lateFee)} de juros e multa</p>}
        {Number(discount) > 0 && <p>Desconto de {formatReais(discount)}</p>}
        {reversal && <p className="font-medium">Estornado. Motivo: {reversal.reason}</p>}
      </div>
      {!reversal && (
        <ReverseMovement
          companyId={companyId}
          movement="financial-entries"
          id={id}
          item={`${summary}, de ${title.description}`}
          hint="O valor sai das entradas e saídas e volta a ficar em aberto."
        />
      )}
    </li>
  );
}
