import {
  ChartColumn,
  ChartPie,
  CircleCheck,
  Clock,
  Coins,
  Eye,
  FileText,
  Pencil,
  Plus,
  Receipt,
  ShoppingCart,
  Trophy,
  Users,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../components/area';
import { DataTable } from '../../../../components/data-table';
import { periodFilter } from '../../../../components/filters';
import { DonutChart } from '../../../../components/donut-chart';
import { Insights } from '../../../../components/insights';
import { MonthChart } from '../../../../components/month-chart';
import { PageHeader } from '../../../../components/page-header';
import { Panel } from '../../../../components/panel';
import { PanelRow } from '../../../../components/panel-row';
import { Ranking } from '../../../../components/ranking';
import { RowLink } from '../../../../components/row-button';
import { Stats } from '../../../../components/stats';
import { Toolbar } from '../../../../components/toolbar';
import { linkClass, primaryButtonClass } from '../../../../components/ui';
import { formatDate, formatMonth, isMonth, todayInBrazil } from '../../../../lib/dates';
import { formatReais, sumAmounts } from '../../../../lib/money';
import { lastMonths, monthView } from '../../../../lib/period';
import {
  approvalOf,
  averageSale,
  type Ranked,
  salesInsights,
  salesTotals,
  soldIn,
  topCustomers,
  topItems,
} from '../../../../lib/sales';
import { type Company, getQuotes, type Quote } from '../../../../lib/session';
import { periodsOf, shareOf } from '../../../../lib/table';
import { trendOf } from '../../../../lib/trend';
import { requireWorkspace } from '../../../../lib/workspace';
import { MonthNav } from '../financeiro/month-nav';
import { QuoteStatus } from './status';

export const metadata: Metadata = { title: 'Orçamentos e vendas' };

const SITUATIONS = {
  esperando: 'Esperando resposta',
  vencido: 'Validade vencida',
  aprovado: 'Aprovado',
  recusado: 'Recusado',
};

function situationOf({ status, validUntil }: Quote, today: string): keyof typeof SITUATIONS {
  if (status === 'APPROVED') return 'aprovado';
  if (status === 'DECLINED') return 'recusado';
  return validUntil && validUntil < today ? 'vencido' : 'esperando';
}

/** Quantos meses os gráficos e as listas dos mais vendidos olham, contando o da tela. */
const CHART_MONTHS = 6;
const MAX_RANKED = 5;

export default async function QuotesPage({ searchParams }: PageProps<'/vendas'>) {
  const { isOwner, capabilities } = await requireWorkspace();
  const { mes } = await searchParams;
  const month = isMonth(mes) ? mes : todayInBrazil().slice(0, 7);
  return (
    <>
      <PageHeader
        icon={FileText}
        title="Orçamentos e vendas"
        parent={{ label: 'Vendas' }}
        actions={
          capabilities.includes('FINANCIAL') &&
          isOwner && (
            <Link href="/vendas/novo" className={primaryButtonClass}>
              <Plus aria-hidden="true" className="size-5" />
              Novo orçamento
            </Link>
          )
        }
      >
        Monte o orçamento e envie ao cliente. Quando ele aprovar, a venda entra sozinha no
        Financeiro.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Quotes key={company.id} company={company} month={month} />}
      </Area>
    </>
  );
}

async function Quotes({ company, month }: { company: Company; month: string }) {
  const [open, approved, declined] = await Promise.all([
    getQuotes(company.id, 'OPEN'),
    getQuotes(company.id, 'APPROVED'),
    getQuotes(company.id, 'DECLINED'),
  ]);
  const quotes = [...open, ...approved, ...declined].sort((a, b) => b.number - a.number);
  const today = todayInBrazil();
  const view = monthView(month);
  const months = lastMonths(month, CHART_MONTHS);
  const now = salesTotals(soldIn(approved, [month]));
  const before = salesTotals(soldIn(approved, [view.previous.to]));
  const recent = soldIn(approved, months);
  const byMonth = months.map((item) => salesTotals(soldIn(approved, [item])));
  const approval = approvalOf(quotes);
  return (
    <>
      <Toolbar title={`Vendas de ${formatMonth(month)}`}>
        <MonthNav path="/vendas" month={month} />
      </Toolbar>
      <Stats
        items={[
          {
            label: 'Vendido',
            value: formatReais(now.total),
            trend: { ...view, change: trendOf(now.total, before.total) },
            note: now.count === 1 ? '1 venda' : `${now.count} vendas`,
            icon: ShoppingCart,
            tone: 'success',
          },
          {
            label: 'Lucro das vendas',
            value: formatReais(now.profit),
            trend: { ...view, change: trendOf(now.profit, before.profit) },
            note:
              now.count > 0
                ? `${shareOf(Number(now.profit), Number(now.total))} do vendido`
                : undefined,
            icon: Coins,
            tone: 'neutral',
          },
          {
            label: 'Valor médio por venda',
            value: formatReais(averageSale(now) ?? '0.00'),
            trend: {
              ...view,
              change: trendOf(averageSale(now) ?? '0', averageSale(before) ?? undefined),
            },
            icon: Receipt,
            tone: 'action',
          },
          {
            label: 'Esperando resposta',
            value: formatReais(sumAmounts(open.map(({ total }) => total))),
            note: open.length === 1 ? '1 orçamento' : `${open.length} orçamentos`,
            icon: Clock,
            tone: 'warning',
          },
        ]}
      />
      {quotes.length > 0 && (
        <PanelRow layout="charts">
          <Panel icon={ChartColumn} title="Vendas por mês">
            <MonthChart
              months={months}
              series={[
                { label: 'Vendido', values: byMonth.map(({ total }) => total) },
                { label: 'Custo', values: byMonth.map(({ cost }) => cost) },
              ]}
            />
          </Panel>
          <Panel icon={ChartPie} title="Resposta dos clientes">
            <Situations open={open} approved={approved} declined={declined} />
            {approval && (
              <p className="flex items-center gap-2 text-sm">
                <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-sucesso" />
                Os clientes aprovaram {approval} dos orçamentos que responderam.
              </p>
            )}
          </Panel>
          <Insights
            items={salesInsights({ quotes, months, today })}
            empty="A análise aparece depois da primeira venda feita por orçamento."
          />
        </PanelRow>
      )}
      <DataTable
        label="Orçamentos"
        searchLabel="Buscar por número, cliente ou item"
        title="number"
        columns={[
          { key: 'number', label: 'Orçamento', sorts: true },
          { key: 'contact', label: 'Cliente', sorts: true },
          { key: 'total', label: 'Total', sorts: true, numeric: true },
          { key: 'date', label: 'Feito em', sorts: true },
          { key: 'validUntil', label: 'Vale até', sorts: true, wide: true },
          { key: 'sale', label: 'Vendido em', sorts: true, wide: true },
          { key: 'situation', label: 'Situação' },
        ]}
        filters={[
          { key: 'situation', label: 'Situação', all: 'Todas', options: SITUATIONS },
          periodFilter('Feito em'),
        ]}
        empty="Nenhum orçamento ainda."
        rows={quotes.map((quote) => {
          const { id, number, contact, items, total, issueDate, validUntil, sale } = quote;
          return {
            id,
            search: [
              `Orçamento ${number}`,
              contact.name,
              contact.document,
              ...items.map(({ description }) => description),
            ].join(' '),
            sort: {
              number,
              contact: contact.name,
              total: Number(total),
              date: issueDate,
              validUntil,
              sale: sale?.date ?? null,
            },
            filters: {
              situation: [situationOf(quote, today)],
              periodo: periodsOf(issueDate, today),
            },
            cells: {
              number: (
                <Link href={`/vendas/${id}`} className={`${linkClass} inline-block py-1.5`}>
                  Orçamento {number}
                </Link>
              ),
              contact: contact.name,
              total: formatReais(total),
              date: formatDate(issueDate),
              validUntil: validUntil && formatDate(validUntil),
              sale: sale && formatDate(sale.date),
              situation: <QuoteStatus quote={quote} today={today} />,
            },
            actions: (
              <>
                <RowLink
                  icon={Eye}
                  label="Ver"
                  item={`orçamento ${number}`}
                  href={`/vendas/${id}`}
                />
                {quote.status === 'OPEN' && (
                  <RowLink
                    icon={Pencil}
                    label="Editar"
                    item={`orçamento ${number}`}
                    href={`/vendas/${id}/editar`}
                  />
                )}
              </>
            ),
          };
        })}
      />
      {recent.length > 0 && (
        <PanelRow layout="pair">
          <Panel icon={Trophy} title="Mais vendidos">
            <RankedList items={topItems(recent)} />
          </Panel>
          <Panel icon={Users} title="Quem mais comprou">
            <RankedList items={topCustomers(recent)} />
          </Panel>
        </PanelRow>
      )}
    </>
  );
}

/** Os primeiros dos últimos meses, em reais. */
const RankedList = ({ items }: { items: Ranked[] }) => (
  <>
    <Ranking
      items={items.slice(0, MAX_RANKED).map(({ id, name, count, amount }) => ({
        id,
        name,
        note: count === 1 ? 'Em 1 venda' : `Em ${count} vendas`,
        value: formatReais(amount),
        size: Number(amount),
      }))}
    />
    <p className="text-sm">Nos últimos {CHART_MONTHS} meses.</p>
  </>
);

/** A cor é sempre a mesma para cada situação, também quando falta uma delas. */
function Situations(groups: Record<'open' | 'approved' | 'declined', Quote[]>) {
  const { open, approved, declined } = groups;
  const count = open.length + approved.length + declined.length;
  const slice = (id: string, name: string, items: Quote[]) => ({
    id,
    name,
    value: items.length,
    text: formatReais(sumAmounts(items.map(({ total }) => total))),
  });
  return (
    <DonutChart
      slices={[
        slice('aprovados', 'Aprovados', approved),
        slice('recusados', 'Recusados', declined),
        slice('esperando', 'Esperando', open),
      ]}
      total={String(count)}
      label={count === 1 ? 'Orçamento' : 'Orçamentos'}
    />
  );
}
