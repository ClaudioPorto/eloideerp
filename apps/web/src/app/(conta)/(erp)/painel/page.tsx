import {
  ArrowLeftRight,
  CalendarCheck,
  ChartColumn,
  HandCoins,
  type LucideIcon,
  Tags,
  Target,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AmountBars } from '../../../../components/amount-bars';
import { BiometricsOffer } from '../../../../components/biometrics';
import { LimitBar } from '../../../../components/limit-bar';
import { MonthChart } from '../../../../components/month-chart';
import { PageHeader } from '../../../../components/page-header';
import { Totals } from '../../../../components/totals';
import {
  cardClass,
  cardTitleClass,
  linkClass,
  secondaryButtonClass,
} from '../../../../components/ui';
import {
  addDays,
  addMonths,
  formatDate,
  formatLongDay,
  formatMonth,
  todayInBrazil,
} from '../../../../lib/dates';
import { formatReais } from '../../../../lib/money';
import {
  type Company,
  getCashFlow,
  getEntries,
  getGrossRevenue,
  getObligations,
  getProducts,
  getResult,
  getTitles,
  getVehicles,
  type Title,
} from '../../../../lib/session';
import { foldInvoices, foldPayments, type Invoice } from '../../../../lib/invoices';
import { resultItems } from '../../../../lib/result';
import { limitHeadline } from '../../../../lib/mei-limit';
import { obligationName } from '../../../../lib/obligations';
import { replenish } from '../../../../lib/purchases';
import { partNeeds } from '../../../../lib/vehicles';
import { requireWorkspace } from '../../../../lib/workspace';

export const metadata: Metadata = { title: 'Início' };

/** Quantos dias à frente o painel avisa de um vencimento, e quantos itens cabem em cada lista. */
const DUE_SOON_DAYS = 7;
const MAX_ITEMS = 5;

/** Quantos meses o gráfico mostra, contando o atual. */
const CHART_MONTHS = 6;

/** Por quantos dias o painel lembra uma obrigação vencida e sem registro. */
const PAST_DUE_DAYS = 30;

export default async function PanelPage() {
  const { me, companies, isOwner, capabilities } = await requireWorkspace();
  return (
    <>
      <PageHeader icon={ChartColumn} title={`Olá, ${me.name}`}>
        Hoje é {formatLongDay(todayInBrazil())}.
      </PageHeader>
      <BiometricsOffer email={me.email} />
      {isOwner && capabilities.includes('FINANCIAL') ? (
        companies.map((company) => (
          <Summary key={company.id} company={company} fiscal={capabilities.includes('FISCAL')} />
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

async function Summary({ company, fiscal }: { company: Company; fiscal: boolean }) {
  const today = todayInBrazil();
  const month = today.slice(0, 7);
  const months = Array.from({ length: CHART_MONTHS }, (_, index) =>
    addMonths(month, index - CHART_MONTHS + 1),
  );
  const [cashFlow, results, open, entries, products, vehicles, revenue, obligations] =
    await Promise.all([
      getCashFlow(company.id, month),
      Promise.all(months.map((item) => getResult(company.id, item))),
      getTitles(company.id),
      getEntries(company.id, month),
      getProducts(company.id),
      getVehicles(company.id),
      fiscal ? getGrossRevenue(company.id, Number(today.slice(0, 4))) : null,
      fiscal ? getOpenObligations(company.id, today) : [],
    ]);
  const result = results.at(-1);
  if (!cashFlow || !result || !open || !entries) return null;
  const items = resultItems(result);
  const { orders, productions } = replenish(products, partNeeds(vehicles));
  const toBuy = orders.flatMap((order) => order.items);
  const lowStock = [...toBuy, ...productions].map(({ product }) => product);
  const stockNotice = lowStock.length > 0 && (
    <Notice
      id="aviso-estoque"
      title={`Hora de repor ${lowStock.length} ${lowStock.length === 1 ? 'item' : 'itens'}`}
      href={toBuy.length > 0 ? '/vendas/compras' : '/vendas/estoque'}
      action={toBuy.length > 0 ? 'Ver o que comprar' : 'Ver o que fazer'}
    >
      {summarize(lowStock.map(({ name }) => name))}
    </Notice>
  );
  if (cashFlow.accounts.length + items.length + open.titles.length === 0) {
    return (
      <>
        {stockNotice}
        <Notice
          title="Seu painel ainda está vazio"
          href="/financeiro/cadastros"
          action="Cadastrar caixa ou banco"
        >
          Cadastre o caixa, os bancos e os cartões da empresa, e as categorias de receitas e
          despesas. Os resumos aparecem aqui conforme você registra entradas e saídas.
        </Notice>
      </>
    );
  }

  const due = foldInvoices(open.titles).filter(
    ({ dueDate }) => dueDate <= addDays(today, DUE_SOON_DAYS),
  );
  const latest = foldPayments(entries.entries)
    .filter(({ reversal }) => !reversal)
    .slice(0, MAX_ITEMS);
  const expenses = items.filter(({ kind }) => kind === 'EXPENSE');
  const meiLimit = revenue?.meiLimit;
  return (
    <>
      {meiLimit && meiLimit.status !== 'WITHIN' && (
        <Notice title={limitHeadline(meiLimit)} href="/fiscal" action="Ver limite do MEI">
          O limite deste ano é {formatReais(meiLimit.amount)}.
        </Notice>
      )}
      {stockNotice}
      <section aria-labelledby="mes" className="flex flex-col gap-3">
        <h2 id="mes" className="text-xl font-semibold first-letter:uppercase">
          {formatMonth(month)}
        </h2>
        <Totals
          items={[
            { label: 'Receitas', value: result.income, look: 'in' },
            { label: 'Despesas', value: result.expense, look: 'out' },
            { label: 'Resultado', value: result.result, look: 'result' },
            { label: 'Saldo das contas', value: cashFlow.total.closing, look: 'balance' },
          ]}
        />
        <p className="text-sm">
          Receitas e despesas contam pela data da venda ou da compra, mesmo que ainda não pagas.
        </p>
      </section>
      <div className="grid items-start gap-4 xl:grid-cols-3">
        <Panel
          id="evolucao"
          icon={ChartColumn}
          title="Receitas e despesas"
          href="/financeiro/resultado"
          action="Ver resultado"
          className="xl:col-span-2"
        >
          <MonthChart
            months={results.map((item, index) => ({
              month: months[index] ?? month,
              income: item?.income ?? '0.00',
              expense: item?.expense ?? '0.00',
            }))}
          />
        </Panel>
        <Panel
          id="categorias"
          icon={Tags}
          title="Despesas por categoria"
          href="/financeiro/resultado"
          action="Ver todas"
        >
          {expenses.length > 0 ? (
            <AmountBars items={expenses} max={MAX_ITEMS} />
          ) : (
            <p>Nenhuma despesa neste mês.</p>
          )}
        </Panel>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Panel
          id="aberto"
          icon={HandCoins}
          title="Em aberto"
          href="/financeiro/titulos"
          action="Ver tudo"
        >
          <Values
            items={[
              ['Falta receber', open.receivable],
              ['Falta pagar', open.payable],
            ]}
          />
          {due.length > 0 ? (
            <>
              <h3 className="font-semibold">Vencidos e a vencer em {DUE_SOON_DAYS} dias</h3>
              <ul className="flex flex-col divide-y divide-areia">
                {due.slice(0, MAX_ITEMS).map((title) => (
                  <DueItem key={title.id} title={title} today={today} />
                ))}
              </ul>
              {due.length > MAX_ITEMS && <p>E mais {due.length - MAX_ITEMS}.</p>}
            </>
          ) : (
            <p>Nada vencido nem a vencer em {DUE_SOON_DAYS} dias.</p>
          )}
        </Panel>
        <Panel
          id="caixa"
          icon={ArrowLeftRight}
          title="Dinheiro no mês"
          href="/financeiro"
          action="Ver entradas e saídas"
        >
          <Values
            items={[
              ['Recebido', cashFlow.total.income],
              ['Pago', cashFlow.total.expense],
            ]}
          />
          {latest.length > 0 && (
            <>
              <h3 className="font-semibold">Últimas entradas e saídas</h3>
              <ul className="flex flex-col divide-y divide-areia">
                {latest.map(({ id, kind, description, amount, paymentDate }) => (
                  <li
                    key={id}
                    className="flex justify-between gap-4 py-3 wrap-anywhere first:pt-0 last:pb-0"
                  >
                    <div>
                      <p>{description}</p>
                      <p className="text-sm">{formatDate(paymentDate)}</p>
                    </div>
                    <p className="shrink-0 font-medium">
                      {formatReais(kind === 'EXPENSE' ? `-${amount}` : amount)}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
        <div className="flex flex-col gap-4 md:max-xl:col-span-2">
          {revenue && meiLimit && (
            <Panel
              id="limite"
              icon={Target}
              title="Limite do MEI"
              href="/fiscal"
              action="Ver receita"
            >
              <LimitBar limit={meiLimit} revenue={revenue.total} />
            </Panel>
          )}
          {obligations.length > 0 && (
            <Panel
              id="obrigacoes"
              icon={CalendarCheck}
              title="Obrigações do MEI"
              href="/fiscal/obrigacoes"
              action="Ver todas"
            >
              <ul className="flex flex-col divide-y divide-areia">
                {obligations.map((item) => (
                  <li
                    key={`${item.obligation}-${item.period}`}
                    className="py-3 first:pt-0 last:pb-0"
                  >
                    <p>{obligationName(item)}</p>
                    <p
                      className={item.dueDate < today ? 'text-sm font-medium text-acao' : 'text-sm'}
                    >
                      {item.dueDate < today
                        ? `Venceu em ${formatDate(item.dueDate)} e está sem registro`
                        : `Vence em ${formatDate(item.dueDate)}`}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}

/** Obrigações sem registro que venceram há pouco ou vencem em breve, mesmo na virada do ano. */
async function getOpenObligations(companyId: string, today: string) {
  const [from, to] = [addDays(today, -PAST_DUE_DAYS), addDays(today, DUE_SOON_DAYS)];
  const years = [...new Set([from, to].map((date) => Number(date.slice(0, 4))))];
  const items = await Promise.all(years.map((year) => getObligations(companyId, year)));
  return items.flat().filter(({ doneOn, dueDate }) => !doneOn && dueDate >= from && dueDate <= to);
}

function DueItem({ title, today }: { title: Title | Invoice; today: string }) {
  const { kind, description, openAmount, dueDate } = title;
  return (
    <li className="flex justify-between gap-4 py-3 wrap-anywhere first:pt-0 last:pb-0">
      <div>
        <p>{description}</p>
        <p className={dueDate < today ? 'text-sm font-medium text-acao' : 'text-sm'}>
          {dueDate < today ? 'Venceu' : 'Vence'} em {formatDate(dueDate)}
        </p>
      </div>
      <p className="shrink-0 text-right font-medium">
        {formatReais(openAmount)}{' '}
        <span className="block text-sm font-normal">
          a {kind === 'EXPENSE' ? 'pagar' : 'receber'}
        </span>
      </p>
    </li>
  );
}

function Values({ items }: { items: [label: string, value: string][] }) {
  return (
    <dl className="flex flex-col divide-y divide-areia">
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-wrap justify-between gap-x-4 py-2">
          <dt>{label}</dt>
          <dd className="font-bold">{formatReais(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "Farinha, Açúcar, Ovos e mais 2." */
function summarize(names: string[]): string {
  const rest = names.length - MAX_ITEMS;
  return `${names.slice(0, MAX_ITEMS).join(', ')}${rest > 0 ? ` e mais ${rest}` : ''}.`;
}

interface LinkedProps {
  title: string;
  href: string;
  action: string;
  children: ReactNode;
}

interface PanelProps extends LinkedProps {
  id: string;
  icon: LucideIcon;
  className?: string;
}

function Panel({ id, icon: Icon, title, href, action, className = '', children }: PanelProps) {
  return (
    <section
      aria-labelledby={id}
      className={`${cardClass} flex min-w-0 flex-col gap-4 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id={id} className={`${cardTitleClass} flex items-center gap-2`}>
          <Icon aria-hidden="true" className="size-5 text-acao" />
          {title}
        </h2>
        <Link href={href} className={`${linkClass} text-sm`}>
          {action}
        </Link>
      </div>
      {children}
    </section>
  );
}

function Notice({ id = 'aviso', title, href, action, children }: LinkedProps & { id?: string }) {
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col items-start gap-4 rounded-2xl bg-areia p-6"
    >
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      <p>{children}</p>
      <Link href={href} className={secondaryButtonClass}>
        {action}
      </Link>
    </section>
  );
}
