import { ArrowDownUp, ChartPie, Landmark } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../components/area';
import { Columns } from '../../../../components/columns';
import { DataTable, type Row } from '../../../../components/data-table';
import { Details } from '../../../../components/details';
import { AmountDonut } from '../../../../components/donut-chart';
import { choicesOf } from '../../../../components/filters';
import { PageHeader } from '../../../../components/page-header';
import { Panel } from '../../../../components/panel';
import { Ranking } from '../../../../components/ranking';
import { Tip } from '../../../../components/tip';
import { Toolbar } from '../../../../components/toolbar';
import { Totals } from '../../../../components/totals';
import { spentByCategory } from '../../../../lib/by-category';
import { type CategoryFilter, categoryFilter } from '../../../../lib/categories';
import { formatDate, formatMonth, isMonth, todayInBrazil } from '../../../../lib/dates';
import { foldPayments, type InvoicePayment, isInvoicePayment } from '../../../../lib/invoices';
import { formatReais, subtractAmounts, sumAmounts } from '../../../../lib/money';
import { monthView } from '../../../../lib/period';
import {
  type Company,
  type Entry,
  getAccounts,
  getCards,
  getCashFlow,
  getCategories,
  getContacts,
  getEntries,
  getMonthBalances,
} from '../../../../lib/session';
import { shareOf } from '../../../../lib/table';
import { trendOf } from '../../../../lib/trend';
import { requireWorkspace } from '../../../../lib/workspace';
import { AddMovement } from './add-movement';
import { EditEntry, EditInvoicePayment, type Registry } from './edit-record';
import { ENTRY_KINDS, KindChip, Note } from './labels';
import { MonthNav } from './month-nav';
import { ReverseMovement } from './reverse-movement';

export const metadata: Metadata = { title: 'Entradas e saídas' };

export default async function FinancialPage({ searchParams }: PageProps<'/financeiro'>) {
  await requireWorkspace();
  const { mes } = await searchParams;
  const month = isMonth(mes) ? mes : todayInBrazil().slice(0, 7);
  return (
    <>
      <PageHeader icon={ArrowDownUp} title="Entradas e saídas" parent={{ label: 'Financeiro' }}>
        O dinheiro que entrou e saiu do caixa e dos bancos, pela data do pagamento.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Month key={company.id} company={company} month={month} />}
      </Area>
    </>
  );
}

async function Month({ company, month }: { company: Company; month: string }) {
  const view = monthView(month);
  const [accounts, cards, categories, contacts, data, cashFlow, [before]] = await Promise.all([
    getAccounts(company.id),
    getCards(company.id),
    getCategories(company.id),
    getContacts(company.id),
    getEntries(company.id, month),
    getCashFlow(company.id, month),
    getMonthBalances(company.id, view.previous),
  ]);
  const activeAccounts = accounts.filter(({ archived }) => !archived);
  const activeCategories = categories.filter(({ archived }) => !archived);
  const activeContacts = contacts.filter(({ archived }) => !archived);
  const today = todayInBrazil();
  const registry = {
    companyId: company.id,
    accounts: activeAccounts,
    categories: activeCategories,
    contacts: activeContacts,
    today,
  };
  const { income = '0.00', expense = '0.00', entries = [] } = data ?? {};
  const byCategory = categoryFilter(
    categories,
    entries.map(({ category }) => category),
  );
  const spent = spentByCategory(
    entries.map((entry) => ({ ...entry, category: byCategory.rootOf(entry.category) })),
  );
  const paidFrom = (cashFlow?.accounts ?? [])
    .filter((account) => Number(account.expense) > 0)
    .sort((a, b) => Number(b.expense) - Number(a.expense));

  return (
    <Columns
      layout="list"
      aside={
        <>
          {spent.length > 0 && (
            <Panel
              icon={ChartPie}
              title="Saídas por categoria"
              link={{ href: `/financeiro/resultado?mes=${month}`, label: 'Ver resultado' }}
            >
              <AmountDonut items={spent} total={sumAmounts(spent.map(({ amount }) => amount))} />
            </Panel>
          )}
          {paidFrom.length > 1 && (
            <Panel icon={Landmark} title="De onde o dinheiro saiu">
              <Ranking
                items={paidFrom.map(({ id, name, expense: paid }) => ({
                  id,
                  name,
                  note: shareOf(Number(paid), Number(expense)),
                  value: formatReais(paid),
                  size: Number(paid),
                }))}
              />
            </Panel>
          )}
          <Tip>
            Registre também as saídas pequenas, como um café ou uma passagem. No fim do mês, são
            elas que explicam para onde foi o dinheiro.
          </Tip>
        </>
      }
    >
      <Toolbar title={formatMonth(month)}>
        <MonthNav path="/financeiro" month={month} />
        <AddMovement
          companyId={company.id}
          accounts={activeAccounts}
          cards={cards.filter(({ archived }) => !archived)}
          categories={activeCategories}
          contacts={activeContacts}
          today={today}
        />
      </Toolbar>
      <Totals
        items={[
          {
            label: 'Recebido',
            value: income,
            trend: { ...view, change: trendOf(income, before?.income) },
            look: 'in',
          },
          {
            label: 'Pago',
            value: expense,
            trend: { ...view, change: trendOf(expense, before?.expense, 'down') },
            look: 'out',
          },
          { label: 'Diferença', value: subtractAmounts(income, expense), look: 'balance' },
        ]}
      />
      <DataTable
        key={month}
        label="Entradas e saídas"
        searchLabel="Buscar por descrição, nome, categoria ou valor"
        title="description"
        columns={[
          { key: 'date', label: 'Data', sorts: true },
          { key: 'description', label: 'Descrição', sorts: true },
          { key: 'kind', label: 'Tipo', sorts: true },
          { key: 'category', label: 'Categoria', sorts: true, wide: true },
          { key: 'contact', label: 'Cliente ou fornecedor', sorts: true },
          { key: 'account', label: 'Caixa ou banco', sorts: true },
          { key: 'amount', label: 'Valor', sorts: true, numeric: true },
        ]}
        filters={[
          { key: 'kind', label: 'Tipo', all: 'Todos', options: ENTRY_KINDS },
          {
            key: 'category',
            label: 'Categoria',
            all: 'Todas',
            options: byCategory.options,
          },
          {
            key: 'account',
            label: 'Caixa ou banco',
            all: 'Todos',
            options: choicesOf(entries.map(({ account }) => account)),
          },
        ]}
        empty="Nenhuma entrada ou saída neste mês."
        rows={foldPayments(entries).map((item) =>
          isInvoicePayment(item)
            ? paymentRow(registry, item, byCategory)
            : entryRow(registry, item, byCategory),
        )}
      />
    </Columns>
  );
}

/** O que foi estornado continua na lista, riscado e fora dos totais. */
const amountText = (amount: string, reversal: Entry['reversal']) => (
  <span className={reversal ? 'line-through' : 'font-semibold'}>{formatReais(amount)}</span>
);

const reversedNote = (reversal: Entry['reversal']) =>
  reversal && <Note>{`Estornado, fora dos totais. Motivo: ${reversal.reason}`}</Note>;

/** A fatura é uma saída só. As compras ficam dentro, porque já contaram no dia de cada uma. */
function paymentRow(registry: Registry, payment: InvoicePayment, byCategory: CategoryFilter): Row {
  const { id, card, amount, description, paymentDate, account, reversal, purchases } = payment;
  return {
    id,
    search: [
      description,
      account.name,
      formatReais(amount),
      ...purchases.flatMap((item) => [
        item.description,
        byCategory.pathOf(item.category),
        item.contact?.name,
      ]),
    ].join(' '),
    sort: {
      date: paymentDate,
      description,
      kind: ENTRY_KINDS.EXPENSE,
      account: account.name,
      amount: -Number(amount),
    },
    filters: {
      kind: ['EXPENSE'],
      category: purchases.flatMap(({ category }) => byCategory.lineageOf(category.id)),
      account: [account.id],
    },
    cells: {
      date: formatDate(paymentDate),
      description: (
        <>
          {description}
          {reversedNote(reversal)}
        </>
      ),
      kind: <KindChip kind="EXPENSE">{ENTRY_KINDS.EXPENSE}</KindChip>,
      account: account.name,
      amount: amountText(`-${amount}`, reversal),
    },
    actions: (
      <>
        <Details label="Ver as compras" item={`da ${description}`}>
          <ul className="flex flex-col divide-y divide-areia">
            {purchases.map((purchase) => (
              <li key={purchase.id} className="flex items-center justify-between gap-4 py-2">
                <div className="min-w-0 wrap-anywhere">
                  <p>
                    {purchase.description}, em {formatDate(purchase.competenceDate)}
                  </p>
                  <p className="text-sm">
                    {purchase.category.name}
                    {purchase.contact && `, ${purchase.contact.name}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {formatReais(purchase.amount)}
                  {!reversal && <EditEntry registry={registry} entry={purchase} />}
                </div>
              </li>
            ))}
          </ul>
        </Details>
        {!reversal && (
          <>
            <EditInvoicePayment registry={registry} payment={{ id, card, description, account }} />
            <ReverseMovement
              companyId={registry.companyId}
              movement={`credit-cards/${card.id}/invoice-payments`}
              id={id}
              item={description}
              hint="O pagamento sai dos totais, e a fatura volta a ficar em aberto."
            />
          </>
        )}
      </>
    ),
  };
}

function entryRow(registry: Registry, entry: Entry, byCategory: CategoryFilter): Row {
  const { id, kind, amount, description, category, contact, account } = entry;
  const { competenceDate, paymentDate, titleId, reversal } = entry;
  const isExpense = kind === 'EXPENSE';
  const signed = isExpense ? `-${amount}` : amount;
  return {
    id,
    search: [
      description,
      byCategory.pathOf(category),
      contact?.name,
      account.name,
      formatReais(amount),
    ].join(' '),
    sort: {
      date: paymentDate,
      description,
      kind: ENTRY_KINDS[kind],
      category: category.name,
      contact: contact?.name ?? null,
      account: account.name,
      amount: Number(signed),
    },
    filters: { kind: [kind], category: byCategory.lineageOf(category.id), account: [account.id] },
    cells: {
      date: formatDate(paymentDate),
      description: (
        <>
          {description}
          {titleId && <Note>{`Estava em “A ${isExpense ? 'pagar' : 'receber'}”`}</Note>}
          {competenceDate !== paymentDate && (
            <Note>{`${isExpense ? 'Compra' : 'Venda'} em ${formatDate(competenceDate)}`}</Note>
          )}
          {reversedNote(reversal)}
        </>
      ),
      kind: <KindChip kind={kind}>{ENTRY_KINDS[kind]}</KindChip>,
      category: category.name,
      contact: contact?.name ?? null,
      account: account.name,
      amount: amountText(signed, reversal),
    },
    actions: !reversal && (
      <>
        <EditEntry registry={registry} entry={entry} />
        <ReverseMovement
          companyId={registry.companyId}
          movement="financial-entries"
          id={id}
          item={description}
          hint={
            titleId
              ? 'O registro sai dos totais, e o valor volta a ficar em aberto.'
              : 'O registro sai dos totais e continua na lista.'
          }
        />
      </>
    ),
  };
}
