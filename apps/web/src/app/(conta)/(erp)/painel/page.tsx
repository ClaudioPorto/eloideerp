import {
  BellRing,
  ChartColumn,
  ChartPie,
  FileText,
  ListChecks,
  Lock,
  Scale,
  ShoppingCart,
  Target,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BiometricsOffer } from '../../../../components/biometrics';
import { AvailableBalance } from '../../../../components/available-balance';
import { AmountDonut } from '../../../../components/donut-chart';
import { Chip } from '../../../../components/icon-tile';
import { MonthChart } from '../../../../components/month-chart';
import { PageHeader } from '../../../../components/page-header';
import { Panel } from '../../../../components/panel';
import { PanelRow } from '../../../../components/panel-row';
import { type Stat, Stats } from '../../../../components/stats';
import { TotalBox } from '../../../../components/summary';
import { Toolbar } from '../../../../components/toolbar';
import { secondaryButtonClass } from '../../../../components/ui';
import { addDays, formatDate, formatLongDay, isMonth, todayInBrazil } from '../../../../lib/dates';
import { limitHeadline } from '../../../../lib/mei-limit';
import { formatReais } from '../../../../lib/money';
import { getNotices } from '../../../../lib/notices-of-company';
import { obligationName } from '../../../../lib/obligations';
import { availableOf, ownerPending } from '../../../../lib/owner-pay';
import {
  type CashForecast,
  duePending,
  FORECAST_DAYS,
  forecastCash,
  latestMovements,
  type Movement,
  noticePending,
  type PendingItem,
} from '../../../../lib/panel';
import { lastMonths, monthView } from '../../../../lib/period';
import { resultItems } from '../../../../lib/result';
import {
  type Company,
  type Contract,
  getCashFlow,
  getEntries,
  getGrossRevenue,
  getMonthResults,
  getObligations,
  getOwnerRecord,
  getResult,
  getTitles,
  type MeiLimit,
  type Result,
} from '../../../../lib/session';
import {
  listNames,
  missingSteps,
  SETUP_PATH,
  type SetupStep,
  setupSteps,
} from '../../../../lib/setup';
import { loadSetup } from '../../../../lib/setup-of-company';
import { shareOf } from '../../../../lib/table';
import { trendOf } from '../../../../lib/trend';
import { requireWorkspace } from '../../../../lib/workspace';
import { ENTRY_KINDS, KindChip } from '../financeiro/labels';
import { MonthNav } from '../financeiro/month-nav';

export const metadata: Metadata = { title: 'Dashboard' };

/** Quantos meses o gráfico mostra, contando o da tela, e quantas movimentações cabem na lista. */
const CHART_MONTHS = 6;
const MAX_MOVEMENTS = 6;

/** O painel lembra uma obrigação desde uns dias antes de vencer até um mês depois. */
const DUE_SOON_DAYS = 7;
const PAST_DUE_DAYS = 30;

export default async function PanelPage({ searchParams }: PageProps<'/painel'>) {
  const { me, companies, isOwner, capabilities } = await requireWorkspace();
  const { mes } = await searchParams;
  const today = todayInBrazil();
  const month = isMonth(mes) ? mes : today.slice(0, 7);
  return (
    <>
      <PageHeader icon={ChartColumn} title="Dashboard">
        Olá, {me.name}! Hoje é {formatLongDay(today)}.
      </PageHeader>
      <BiometricsOffer email={me.email} />
      {isOwner && capabilities.includes('FINANCIAL') ? (
        companies.map((company) => (
          <Summary
            key={company.id}
            company={company}
            month={month}
            today={today}
            capabilities={capabilities}
          />
        ))
      ) : (
        <Notice title="Sua empresa está cadastrada" href="/empresa" action="Ver dados da empresa">
          {isOwner
            ? 'Os resumos do financeiro não fazem parte do seu contrato.'
            : 'Os resumos do financeiro aparecem só para quem cadastrou a empresa.'}
        </Notice>
      )}
    </>
  );
}

interface SummaryProps {
  company: Company;
  /** Mês dos números, AAAA-MM. O fluxo previsto e as pendências são sempre de hoje. */
  month: string;
  today: string;
  capabilities: Contract['capabilities'];
}

async function Summary({ company, month, today, capabilities }: SummaryProps) {
  const fiscal = capabilities.includes('FISCAL');
  const months = lastMonths(month, CHART_MONTHS);
  const [cashFlow, result, results, open, entries, notices, revenue, obligations, setup, record] =
    await Promise.all([
      getCashFlow(company.id, today.slice(0, 7)),
      getResult(company.id, month),
      getMonthResults(company.id, { from: months[0]!, to: month }),
      getTitles(company.id),
      getEntries(company.id, month),
      getNotices(company),
      fiscal ? getGrossRevenue(company.id, Number(month.slice(0, 4))) : null,
      fiscal ? getOpenObligations(company.id, today) : [],
      loadSetup(company, capabilities),
      getOwnerRecord(company.id),
    ]);
  if (!cashFlow || !result || !open || !entries) return null;
  const meiLimit = revenue?.meiLimit;
  // Só o que impede de usar: o que a pessoa pulou por escolha fica no resumo do guia.
  const missing = missingSteps(setupSteps(setup)).filter(({ need }) => need === 'required');
  const balance = cashFlow.total.closing;
  const available = availableOf(balance, record);
  const others = [
    ...limitPending(meiLimit),
    ...ownerPending(record, open.titles, available, today),
    ...duePending(open.titles, today),
    ...obligations.map((item): PendingItem => ({
      id: `${item.obligation}-${item.period}`,
      isUrgent: item.dueDate < today,
      text:
        item.dueDate < today
          ? `${obligationName(item)} venceu em ${formatDate(item.dueDate)} e está sem registro`
          : `${obligationName(item)} vence em ${formatDate(item.dueDate)}`,
      href: '/fiscal/obrigacoes',
    })),
    ...noticePending(notices),
  ];
  const pending = [...setupPending(missing), ...others];
  const hasMovement = results.some(
    ({ income, expense }) => Number(income) > 0 || Number(expense) > 0,
  );
  if (cashFlow.accounts.length + open.titles.length === 0 && !hasMovement) {
    return (
      <>
        <Notice
          title="Termine o cadastro da sua empresa"
          href={SETUP_PATH}
          action="Continuar o cadastro"
        >
          Falta {listNames(missing.map((step) => step.missing))}. Uma pergunta de cada vez, e o
          painel começa a mostrar os seus números.
        </Notice>
        {others.length > 0 && <Pending items={others} />}
      </>
    );
  }

  const expenses = resultItems(result, 'EXPENSE');
  return (
    <>
      <Toolbar title={monthView(month).title}>
        <MonthNav path="/painel" month={month} />
      </Toolbar>
      <AvailableBalance balance={balance} record={record} open={open.titles} today={today} />
      <Stats
        items={[
          ...resultStats(result, results.at(-2)),
          meiLimit
            ? {
                label: `Limite do MEI em ${month.slice(0, 4)}`,
                value: formatReais(meiLimit.amount),
                share: `${meiLimit.usedPercent.replace('.', ',')}%`,
                progress: Number(meiLimit.usedPercent),
                icon: Target,
                tone: 'action',
              }
            : {
                label: 'Saldo das contas',
                value: formatReais(balance),
                icon: Wallet,
                tone: 'neutral',
              },
        ]}
      />
      <PanelRow layout="charts">
        <Panel
          icon={ChartColumn}
          title="Receitas x Despesas"
          link={{ href: `/financeiro/fluxo?mes=${month}`, label: 'Fluxo de caixa' }}
        >
          <MonthChart
            months={results.map((item) => item.month)}
            series={[
              { label: 'Receitas', values: results.map(({ income }) => income) },
              { label: 'Despesas', values: results.map(({ expense }) => expense) },
            ]}
          />
        </Panel>
        <Panel
          icon={ChartPie}
          title="Despesas por categoria"
          link={{ href: `/financeiro/resultado?mes=${month}`, label: 'Ver todas' }}
        >
          {expenses.length > 0 ? (
            <AmountDonut items={expenses} total={result.expense} />
          ) : (
            <p>Nenhuma despesa neste mês.</p>
          )}
        </Panel>
        <Statement result={result} month={month} />
      </PanelRow>
      <PanelRow layout="list">
        <Movements
          items={latestMovements(entries.entries, open.titles, month, today, MAX_MOVEMENTS)}
          month={month}
        />
        <Forecast
          balance={available}
          hasReserve={Boolean(record?.owner)}
          forecast={forecastCash(open.titles, available, today, record?.nextReserve)}
        />
        <Pending items={pending} />
      </PanelRow>
    </>
  );
}

function resultStats(
  { income, expense, result }: Result,
  before: { income: string; expense: string; result: string } | undefined,
): Stat[] {
  const previousLabel = 'mês anterior';
  return [
    {
      label: 'Receitas',
      value: formatReais(income),
      trend: { change: trendOf(income, before?.income), previousLabel },
      icon: ShoppingCart,
      tone: 'success',
    },
    {
      label: 'Despesas',
      value: formatReais(expense),
      trend: { change: trendOf(expense, before?.expense, 'down'), previousLabel },
      icon: Wallet,
      tone: 'action',
    },
    {
      label: 'Resultado',
      value: formatReais(result),
      trend: { change: trendOf(result, before?.result), previousLabel },
      icon: Scale,
      tone: 'neutral',
    },
  ];
}

const setupPending = (missing: SetupStep[]): PendingItem[] =>
  missing.length > 0
    ? [
        {
          id: 'cadastro',
          isUrgent: false,
          text: `Termine o cadastro: falta ${listNames(missing.map((step) => step.missing))}`,
          href: SETUP_PATH,
        },
      ]
    : [];

/** Só aparece quando o limite está perto de acabar ou já passou. */
const limitPending = (limit: MeiLimit | null | undefined): PendingItem[] =>
  limit && limit.status !== 'WITHIN'
    ? [{ id: 'limite', isUrgent: true, text: limitHeadline(limit), href: '/fiscal' }]
    : [];

/** O resultado em três contas. As receitas e despesas contam mesmo antes de pagas. */
function Statement({ result, month }: { result: Result; month: string }) {
  const { income, expense, result: left } = result;
  return (
    <Panel
      icon={FileText}
      title="Resultado do mês"
      link={{ href: `/financeiro/resultado?mes=${month}`, label: 'Ver completo' }}
    >
      <dl className="flex flex-col divide-y divide-areia">
        {[
          ['O que você vendeu', income],
          ['(−) O que você gastou', expense],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-wrap justify-between gap-x-4 py-2.5">
            <dt>{label}</dt>
            <dd className="font-semibold">{formatReais(value!)}</dd>
          </div>
        ))}
        {Number(income) > 0 && (
          <div className="flex flex-wrap justify-between gap-x-4 py-2.5">
            <dt>Parte que sobra</dt>
            <dd className="font-semibold">{shareOf(Number(left), Number(income))}</dd>
          </div>
        )}
      </dl>
      <ResultBox label={Number(left) < 0 ? 'Faltou' : 'Sobrou'} value={left} />
      <p className="text-sm">
        Conta pela data da venda ou da compra, mesmo que ainda não tenha sido paga.
      </p>
    </Panel>
  );
}

/** Verde quando é positivo. O sinal também aparece no número. */
const ResultBox = ({ label, value }: { label: string; value: string }) => (
  <TotalBox
    label={label}
    value={formatReais(value)}
    tone={Number(value) < 0 ? 'action' : 'success'}
  />
);

const SITUATIONS = {
  paid: { INCOME: 'Recebido', EXPENSE: 'Pago', tone: 'success' },
  today: { INCOME: 'Vence hoje', EXPENSE: 'Vence hoje', tone: 'warning' },
  late: { INCOME: 'Em atraso', EXPENSE: 'Em atraso', tone: 'action' },
} as const;

function Movements({ items, month }: { items: Movement[]; month: string }) {
  return (
    <Panel
      icon={ListChecks}
      title="Últimas movimentações"
      link={{ href: `/financeiro?mes=${month}`, label: 'Ver todas' }}
    >
      {items.length > 0 ? (
        <div className="@container">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-primaria-claro text-left">
                <th scope="col" className="rounded-l-lg px-2.5 py-2">
                  Data
                </th>
                <th scope="col" className="px-2.5 py-2">
                  Descrição
                </th>
                <th scope="col" className="hidden px-2.5 py-2 @lg:table-cell">
                  Tipo
                </th>
                <th scope="col" className="px-2.5 py-2 text-right @max-lg:rounded-r-lg">
                  Valor
                </th>
                <th scope="col" className="hidden rounded-r-lg px-2.5 py-2 @lg:table-cell">
                  Situação
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map(({ id, date, description, kind, amount, situation }) => {
                const { tone, ...labels } = SITUATIONS[situation];
                return (
                  <tr key={id} className="border-b border-areia last:border-0">
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      {date.slice(8)}/{date.slice(5, 7)}
                    </td>
                    <th scope="row" className="px-2.5 py-2 text-left font-normal wrap-anywhere">
                      {description}
                    </th>
                    <td className="hidden px-2.5 py-2 @lg:table-cell">
                      <KindChip kind={kind}>{ENTRY_KINDS[kind]}</KindChip>
                    </td>
                    <td className="px-2.5 py-2 text-right font-semibold whitespace-nowrap">
                      {formatReais(kind === 'EXPENSE' ? `-${amount}` : amount)}
                      <span className="block text-xs font-normal @lg:hidden">{labels[kind]}</span>
                    </td>
                    <td className="hidden px-2.5 py-2 @lg:table-cell">
                      <Chip dot tone={tone}>
                        {labels[kind]}
                      </Chip>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Nenhuma entrada ou saída neste mês.</p>
      )}
    </Panel>
  );
}

interface ForecastProps {
  /** Já sem o que está reservado. */
  balance: string;
  hasReserve: boolean;
  forecast: CashForecast;
}

function Forecast({ balance, hasReserve, forecast }: ForecastProps) {
  const { receivable, payable, toReserve, projected } = forecast;
  const lines = [
    {
      label: hasReserve ? 'Disponível hoje' : 'Saldo de hoje',
      ...{ value: balance, icon: Wallet, color: 'text-primaria' },
    },
    { label: 'A receber', value: receivable, icon: TrendingUp, color: 'text-sucesso' },
    { label: 'A pagar', value: payable, icon: TrendingDown, color: 'text-acao' },
    ...(Number(toReserve) > 0
      ? [
          {
            label: 'A reservar para os encargos',
            ...{ value: toReserve, icon: Lock, color: 'text-acao' },
          },
        ]
      : []),
  ];
  return (
    <Panel icon={TrendingUp} title={`Próximos ${FORECAST_DAYS} dias`}>
      <dl className="flex flex-col divide-y divide-areia">
        {lines.map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="flex items-center justify-between gap-3 py-2.5">
            <dt className="flex items-center gap-2.5">
              <Icon aria-hidden="true" className={`size-5 shrink-0 ${color}`} />
              {label}
            </dt>
            <dd className="font-semibold whitespace-nowrap">{formatReais(value)}</dd>
          </div>
        ))}
      </dl>
      <ResultBox label="Saldo previsto" value={projected} />
      <p className="text-sm">Conta também o que já venceu e continua em aberto.</p>
    </Panel>
  );
}

function Pending({ items }: { items: PendingItem[] }) {
  return (
    <Panel icon={BellRing} title="Alertas e pendências" badge={items.length}>
      {items.length > 0 ? (
        <ul className="flex flex-col divide-y divide-areia">
          {items.map(({ id, isUrgent, text, href }) => (
            <li key={id}>
              <Link
                href={href}
                className="flex min-h-11 items-center gap-3 py-2 wrap-anywhere hover:underline"
              >
                <span
                  aria-hidden="true"
                  className={`size-2.5 shrink-0 rounded-full ${isUrgent ? 'bg-acao' : 'bg-grafico-3'}`}
                />
                {text}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>Tudo em dia.</p>
      )}
    </Panel>
  );
}

/** Obrigações sem registro que venceram há pouco ou vencem em breve, mesmo na virada do ano. */
async function getOpenObligations(companyId: string, today: string) {
  const [from, to] = [addDays(today, -PAST_DUE_DAYS), addDays(today, DUE_SOON_DAYS)];
  const years = [...new Set([from, to].map((date) => Number(date.slice(0, 4))))];
  const items = await Promise.all(years.map((year) => getObligations(companyId, year)));
  return items.flat().filter(({ doneOn, dueDate }) => !doneOn && dueDate >= from && dueDate <= to);
}

interface NoticeProps {
  title: string;
  href: string;
  action: string;
  children: ReactNode;
}

function Notice({ title, href, action, children }: NoticeProps) {
  return (
    <section
      aria-labelledby="aviso"
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl bg-areia p-5"
    >
      <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1 wrap-anywhere">
        <h2 id="aviso" className="text-lg font-semibold">
          {title}
        </h2>
        <p>{children}</p>
      </div>
      <Link href={href} className={secondaryButtonClass}>
        {action}
      </Link>
    </section>
  );
}
