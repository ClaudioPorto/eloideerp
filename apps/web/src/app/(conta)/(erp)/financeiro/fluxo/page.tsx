import { ArrowLeftRight, ChartColumn, ChartLine, ChartPie } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../components/area';
import { AvailableBalance } from '../../../../../components/available-balance';
import { AmountDonut } from '../../../../../components/donut-chart';
import { LineChart } from '../../../../../components/line-chart';
import { MonthChart } from '../../../../../components/month-chart';
import { PageHeader } from '../../../../../components/page-header';
import { Panel } from '../../../../../components/panel';
import { PanelRow } from '../../../../../components/panel-row';
import { Toolbar } from '../../../../../components/toolbar';
import { Totals } from '../../../../../components/totals';
import { formatDate, formatMonth, isMonth, todayInBrazil } from '../../../../../lib/dates';
import { formatReais, sumAmounts } from '../../../../../lib/money';
import { lastMonths } from '../../../../../lib/period';
import {
  type AccountBalance,
  type Balance,
  type Company,
  getCashFlow,
  getMonthBalances,
  getOwnerRecord,
  getTitles,
} from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { MonthNav } from '../month-nav';

export const metadata: Metadata = { title: 'Fluxo de caixa' };

const PATH = '/financeiro/fluxo';

export default async function CashFlowPage({ searchParams }: PageProps<'/financeiro/fluxo'>) {
  await requireWorkspace();
  const { mes } = await searchParams;
  const month = isMonth(mes) ? mes : todayInBrazil().slice(0, 7);
  return (
    <>
      <PageHeader
        icon={ArrowLeftRight}
        title="Fluxo de caixa"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      >
        O dinheiro que entrou e saiu das contas, pela data do pagamento. Valores ainda em aberto não
        aparecem aqui, e transferências entre as suas contas não são entradas nem saídas.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <CashFlow key={company.id} company={company} month={month} />}
      </Area>
    </>
  );
}

/** Quantos meses os gráficos mostram, contando o da tela. */
const CHART_MONTHS = 6;

async function CashFlow({ company, month }: { company: Company; month: string }) {
  const today = todayInBrazil();
  // A reserva é a de hoje: em outro mês, não explica o saldo.
  const isNow = month === today.slice(0, 7);
  const [cashFlow, balances, record, open] = await Promise.all([
    getCashFlow(company.id, month),
    getMonthBalances(company.id, { from: lastMonths(month, CHART_MONTHS)[0]!, to: month }),
    isNow ? getOwnerRecord(company.id) : null,
    isNow ? getTitles(company.id) : null,
  ]);
  const { accounts = [], total } = cashFlow ?? {};
  const months = balances.map((item) => item.month);
  // Uma conta no negativo não tem fatia: ela aparece na lista, com o saldo dela.
  const positive = accounts
    .filter(({ closing }) => Number(closing) > 0)
    .map(({ id, name, closing }) => ({ id, name, amount: closing }));
  return (
    <div className="flex flex-col gap-6">
      <Toolbar title={formatMonth(month)}>
        <MonthNav path={PATH} month={month} />
      </Toolbar>
      {accounts.length === 0 && <p>Nenhuma conta tinha saldo inicial até este mês.</p>}
      {total && accounts.length > 0 && (
        <AvailableBalance
          balance={total.closing}
          record={record}
          open={open?.titles ?? []}
          today={today}
        />
      )}
      {total && accounts.length > 1 && <BalanceItem title="Todas as contas" balance={total} />}
      {accounts.length > 0 && (
        <PanelRow layout="charts">
          <Panel icon={ChartColumn} title="Entradas x Saídas">
            <MonthChart
              months={months}
              series={[
                { label: 'Entradas', values: balances.map(({ income }) => income) },
                { label: 'Saídas', values: balances.map(({ expense }) => expense) },
              ]}
            />
          </Panel>
          <Panel icon={ChartLine} title="Saldo no fim de cada mês">
            <LineChart
              months={months}
              series={[{ label: 'Saldo', values: balances.map(({ closing }) => closing) }]}
            />
          </Panel>
          <Panel icon={ChartPie} title="Onde está o dinheiro">
            {positive.length > 0 ? (
              <AmountDonut
                items={positive}
                total={sumAmounts(positive.map(({ amount }) => amount))}
              />
            ) : (
              <p>Nenhuma conta com saldo no fim deste mês.</p>
            )}
          </Panel>
        </PanelRow>
      )}
      {accounts.map((account) => (
        <BalanceItem
          key={account.id}
          title={account.name}
          balance={account}
          notes={accountNotes(account, month)}
        />
      ))}
    </div>
  );
}

/** O que explica o saldo da conta além das entradas e saídas. */
function accountNotes(
  { openingDate, transferredIn, transferredOut }: AccountBalance,
  month: string,
) {
  const notes: string[] = [];
  if (openingDate.startsWith(month)) {
    notes.push(
      `O saldo inicial é o de ${formatDate(openingDate)}, informado no cadastro da conta.`,
    );
  }
  if (transferredIn !== '0.00')
    notes.push(`Recebeu ${formatReais(transferredIn)} de outras contas.`);
  if (transferredOut !== '0.00')
    notes.push(`Enviou ${formatReais(transferredOut)} a outras contas.`);
  return notes;
}

interface BalanceItemProps {
  title: string;
  balance: Balance;
  notes?: string[];
}

function BalanceItem({ title, balance, notes = [] }: BalanceItemProps) {
  const { opening, income, expense, closing } = balance;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold wrap-anywhere">{title}</h3>
      <Totals
        items={[
          { label: 'Saldo inicial', value: opening, look: 'balance' },
          { label: 'Entradas', value: income, look: 'in' },
          { label: 'Saídas', value: expense, look: 'out' },
          { label: 'Saldo final', value: closing, look: 'balance' },
        ]}
      />
      {notes.map((note) => (
        <p key={note} className="text-sm">
          {note}
        </p>
      ))}
    </div>
  );
}
