import {
  ChartColumn,
  FileText,
  type LucideIcon,
  Scale,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../components/area';
import { AmountBars } from '../../../../../components/amount-bars';
import { MonthChart } from '../../../../../components/month-chart';
import { PageHeader } from '../../../../../components/page-header';
import { Panel } from '../../../../../components/panel';
import { Toolbar } from '../../../../../components/toolbar';
import { Totals } from '../../../../../components/totals';
import { addMonths, formatMonth, isMonth, todayInBrazil } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import { monthNote, resultItems } from '../../../../../lib/result';
import { type Company, getResult, type Result } from '../../../../../lib/session';
import { shareOf } from '../../../../../lib/table';
import { requireWorkspace } from '../../../../../lib/workspace';
import { MonthNav } from '../month-nav';

export const metadata: Metadata = { title: 'Resultado' };

const PATH = '/financeiro/resultado';

export default async function ResultPage({ searchParams }: PageProps<'/financeiro/resultado'>) {
  await requireWorkspace();
  const { mes } = await searchParams;
  const month = isMonth(mes) ? mes : todayInBrazil().slice(0, 7);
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
        {(company) => <MonthResult key={company.id} company={company} month={month} />}
      </Area>
    </>
  );
}

/** Quantos meses o gráfico mostra, contando o da tela. */
const CHART_MONTHS = 6;

async function MonthResult({ company, month }: { company: Company; month: string }) {
  const months = Array.from({ length: CHART_MONTHS }, (_, index) =>
    addMonths(month, index - CHART_MONTHS + 1),
  );
  const results = await Promise.all(months.map((item) => getResult(company.id, item)));
  const data = results.at(-1);
  const before = results.at(-2);
  const { income = '0.00', expense = '0.00', result = '0.00' } = data ?? {};
  const items = resultItems(data);
  const last = months.at(-2)!;
  const share = (value: string) => shareOf(Number(value), Number(income));
  return (
    <div className="flex flex-col gap-6">
      <Toolbar title={formatMonth(month)}>
        <MonthNav path={PATH} month={month} />
      </Toolbar>
      <Totals
        items={[
          { label: 'Receitas', value: income, note: monthNote(last, before?.income), look: 'in' },
          {
            label: 'Despesas',
            value: expense,
            note: monthNote(last, before?.expense),
            look: 'out',
          },
          {
            label: 'Resultado',
            value: result,
            note: monthNote(last, before?.result),
            look: 'result',
          },
        ]}
      />
      {items.length === 0 && <p>Nenhuma receita ou despesa neste mês.</p>}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel icon={FileText} title="Demonstrativo do mês">
          <table className="w-full">
            <thead>
              <tr className="bg-primaria-claro text-left text-sm">
                <th scope="col" className="rounded-l-xl px-3 py-2">
                  Conta
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Valor
                </th>
                <th scope="col" className="rounded-r-xl px-3 py-2 text-right">
                  % da receita
                </th>
              </tr>
            </thead>
            <tbody>
              {[
                { label: 'O que você vendeu', value: income },
                { label: '(−) O que você gastou', value: expense },
                { label: '(=) O que sobrou', value: result },
              ].map(({ label, value }) => (
                <tr
                  key={label}
                  className="border-b border-areia last:border-0 last:bg-acao-claro last:font-bold last:text-acao"
                >
                  <th scope="row" className="rounded-l-xl px-3 py-3 text-left font-[inherit]">
                    {label}
                  </th>
                  <td className="px-3 py-3 text-right whitespace-nowrap">{formatReais(value)}</td>
                  <td className="rounded-r-xl px-3 py-3 text-right">{share(value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel icon={ChartColumn} title={`Últimos ${CHART_MONTHS} meses`}>
          <MonthChart
            months={results.map((item, index) => ({
              month: months[index]!,
              income: item?.income ?? '0.00',
              expense: item?.expense ?? '0.00',
            }))}
          />
        </Panel>
        <Categories
          icon={TrendingUp}
          title="Receitas por categoria"
          items={items.filter(({ kind }) => kind === 'INCOME')}
        />
        <Categories
          icon={TrendingDown}
          title="Despesas por categoria"
          items={items.filter(({ kind }) => kind === 'EXPENSE')}
        />
      </div>
    </div>
  );
}

interface CategoriesProps {
  icon: LucideIcon;
  title: string;
  items: Result['categories'];
}

function Categories({ icon, title, items }: CategoriesProps) {
  if (items.length === 0) return null;
  return (
    <Panel icon={icon} title={title}>
      <AmountBars items={items} />
    </Panel>
  );
}
