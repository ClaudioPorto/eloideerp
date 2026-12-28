import {
  ChartLine,
  FileText,
  Percent,
  Scale,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AmountTree } from '../../../../../components/amount-tree';
import { Area } from '../../../../../components/area';
import { Donut, toSlices } from '../../../../../components/donut-chart';
import { Insights } from '../../../../../components/insights';
import { LineChart } from '../../../../../components/line-chart';
import { PageHeader } from '../../../../../components/page-header';
import { Panel } from '../../../../../components/panel';
import { PanelRow } from '../../../../../components/panel-row';
import { Stats } from '../../../../../components/stats';
import { Toolbar } from '../../../../../components/toolbar';
import { topShares } from '../../../../../lib/chart';
import { isMonth, isYear, todayInBrazil } from '../../../../../lib/dates';
import { resultInsights } from '../../../../../lib/insights';
import { formatReais } from '../../../../../lib/money';
import { lastMonths, monthView, yearView } from '../../../../../lib/period';
import { type ResultItem, resultItems } from '../../../../../lib/result';
import { type Company, getMonthResults, getPeriodResult } from '../../../../../lib/session';
import { shareOf } from '../../../../../lib/table';
import { trendOf } from '../../../../../lib/trend';
import { requireWorkspace } from '../../../../../lib/workspace';
import { YearNav } from '../../fiscal/year-nav';
import { MonthNav } from '../month-nav';

export const metadata: Metadata = { title: 'Resultado' };

const PATH = '/financeiro/resultado';

export default async function ResultPage({ searchParams }: PageProps<'/financeiro/resultado'>) {
  await requireWorkspace();
  const { mes, ano } = await searchParams;
  const today = todayInBrazil();
  const month = isMonth(mes) ? mes : today.slice(0, 7);
  const year = isYear(ano) ? Number(ano) : null;
  return (
    <>
      <PageHeader
        icon={Scale}
        title="Resultado"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      >
        Receitas menos despesas, pela data da venda ou da compra, mesmo que ainda não tenham sido
        pagas. Juros, multas e descontos contam na data do pagamento. Não é o saldo das contas nem o
        faturamento para fins de imposto.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => (
          <PeriodResult
            key={company.id}
            company={company}
            month={month}
            year={year}
            today={today}
          />
        )}
      </Area>
    </>
  );
}

/** Quantos meses a evolução mostra quando a tela é de um mês só. */
const CHART_MONTHS = 6;

interface PeriodResultProps {
  company: Company;
  month: string;
  /** Preenchido quando a tela mostra o ano inteiro. */
  year: number | null;
  today: string;
}

async function PeriodResult({ company, month, year, today }: PeriodResultProps) {
  const view = year === null ? monthView(month) : yearView(year, today);
  const chart = year === null ? { from: lastMonths(month, CHART_MONTHS)[0]!, to: month } : view;
  const [data, before, months] = await Promise.all([
    getPeriodResult(company.id, view),
    getPeriodResult(company.id, view.previous),
    getMonthResults(company.id, chart),
  ]);
  if (!data) return null;
  const { income, expense, result } = data;
  const [incomes, expenses] = [resultItems(data, 'INCOME'), resultItems(data, 'EXPENSE')];
  const isEmpty = incomes.length + expenses.length === 0;
  return (
    <>
      <Toolbar title={view.title}>
        <PeriodSwitch month={month} year={year} today={today} />
        {year === null ? (
          <MonthNav path={PATH} month={month} />
        ) : (
          <YearNav path={PATH} year={year} />
        )}
      </Toolbar>
      <Stats
        items={[
          {
            label: 'Receitas',
            value: formatReais(income),
            trend: { ...view, change: trendOf(income, before?.income) },
            icon: ShoppingCart,
            tone: 'success',
          },
          {
            label: 'Despesas',
            value: formatReais(expense),
            trend: { ...view, change: trendOf(expense, before?.expense, 'down') },
            icon: Wallet,
            tone: 'action',
          },
          {
            label: 'Resultado',
            value: formatReais(result),
            trend: { ...view, change: trendOf(result, before?.result) },
            icon: Scale,
            tone: 'neutral',
          },
          {
            label: 'Sobra das receitas',
            value: shareOf(Number(result), Number(income)) || 'Sem receitas',
            note:
              before && Number(before.income) > 0
                ? `${shareOf(Number(before.result), Number(before.income))} no período anterior`
                : undefined,
            icon: Percent,
            tone: 'warning',
          },
        ]}
      />
      {isEmpty && <p>Nenhuma receita ou despesa {year === null ? 'neste mês' : 'neste ano'}.</p>}
      <PanelRow layout="charts">
        <Panel icon={FileText} title="Demonstrativo">
          <Statement income={income} expense={expense} result={result} {...{ incomes, expenses }} />
        </Panel>
        <Panel icon={ChartLine} title="Evolução">
          <LineChart
            accumulates
            months={months.map((item) => item.month)}
            series={[
              { label: 'Receitas', values: months.map((item) => item.income) },
              { label: 'Despesas', values: months.map((item) => item.expense) },
              { label: 'Resultado', values: months.map((item) => item.result) },
            ]}
          />
        </Panel>
        <Insights
          items={resultInsights(data, before, view.previousText)}
          empty="A análise aparece quando houver receitas ou despesas."
        />
      </PanelRow>
      {!isEmpty && (
        <PanelRow layout="pair">
          {expenses.length > 0 && (
            <Panel icon={TrendingDown} title="Despesas por categoria">
              <Categories items={expenses} total={expense} />
            </Panel>
          )}
          {incomes.length > 0 && (
            <Panel icon={TrendingUp} title="Receitas por categoria">
              <Categories items={incomes} total={income} />
            </Panel>
          )}
        </PanelRow>
      )}
    </>
  );
}

/** Troca entre o mês e o ano. */
function PeriodSwitch({ month, year, today }: Omit<PeriodResultProps, 'company'>) {
  const options = [
    {
      label: 'Mês',
      href: year === null || today.startsWith(String(year)) ? PATH : `${PATH}?mes=${year}-12`,
      isCurrent: year === null,
    },
    {
      label: 'Ano',
      href: `${PATH}?ano=${year ?? month.slice(0, 4)}`,
      isCurrent: year !== null,
    },
  ];
  return (
    <nav
      aria-label="Período"
      className="flex rounded-xl border border-primaria/40 bg-white p-1 text-sm font-medium"
    >
      {options.map(({ label, href, isCurrent }) => (
        <Link
          key={label}
          href={href}
          aria-current={isCurrent ? 'page' : undefined}
          className="flex min-h-9 items-center rounded-lg px-4 text-primaria aria-[current]:bg-primaria aria-[current]:text-white"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

interface CategoriesProps {
  /** Do maior para o menor. */
  items: ResultItem[];
  total: string;
}

const Categories = ({ items, total }: CategoriesProps) => (
  <div className="@container">
    <div className="flex flex-col items-center gap-6 @md:flex-row @md:items-start">
      <Donut slices={toSlices(topShares(items))} total={formatReais(total)} />
      <div className="w-full min-w-0 flex-1">
        <AmountTree items={items} total={total} />
      </div>
    </div>
  </div>
);

interface StatementProps {
  income: string;
  expense: string;
  result: string;
  incomes: ResultItem[];
  expenses: ResultItem[];
}

/** Cada categoria principal, com a parte dela nas receitas. */
function Statement({ income, expense, result, incomes, expenses }: StatementProps) {
  const share = (value: string) => shareOf(Number(value), Number(income));
  const lines = (items: ResultItem[]) =>
    items.map(({ id, name, amount }) => (
      <tr key={id} className="border-b border-areia">
        <th scope="row" className="py-1.5 pr-2 pl-6 text-left font-normal wrap-anywhere">
          {name}
        </th>
        <td className="px-2 py-1.5 text-right whitespace-nowrap">{formatReais(amount)}</td>
        <td className="py-1.5 pr-3 pl-2 text-right">{share(amount)}</td>
      </tr>
    ));
  const sum = (label: string, value: string, color: string) => (
    <tr className={`font-bold ${color}`}>
      <th scope="row" className="rounded-l-lg px-3 py-2 text-left">
        {label}
      </th>
      <td className="px-2 py-2 text-right whitespace-nowrap">{formatReais(value)}</td>
      <td className="rounded-r-lg py-2 pr-3 pl-2 text-right">{share(value)}</td>
    </tr>
  );
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left">
          <th scope="col" className="px-3 pb-2">
            Conta
          </th>
          <th scope="col" className="px-2 pb-2 text-right">
            Valor
          </th>
          <th scope="col" className="pr-3 pb-2 pl-2 text-right">
            % da receita
          </th>
        </tr>
      </thead>
      <tbody>
        {sum('Receitas', income, 'bg-primaria-claro')}
        {lines(incomes)}
        {sum('(−) Despesas', expense, 'bg-primaria-claro')}
        {lines(expenses)}
        {sum(
          '(=) Resultado',
          result,
          Number(result) < 0 ? 'bg-acao text-white' : 'bg-sucesso-claro text-sucesso',
        )}
      </tbody>
    </table>
  );
}
