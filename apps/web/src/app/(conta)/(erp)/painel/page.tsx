import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Totals } from '../../../../components/totals';
import { linkClass, secondaryButtonClass } from '../../../../components/ui';
import { addDays, formatDate, formatMonth, todayInBrazil } from '../../../../lib/dates';
import { formatReais } from '../../../../lib/money';
import {
  type Company,
  getCashFlow,
  getGrossRevenue,
  getObligations,
  getResult,
  getTitles,
  type Title,
} from '../../../../lib/session';
import { limitHeadline } from '../../../../lib/mei-limit';
import { obligationName } from '../../../../lib/obligations';
import { requireWorkspace } from '../../../../lib/workspace';

export const metadata: Metadata = { title: 'Início' };

/** Quantos dias à frente o painel avisa de um vencimento, e quantos avisos cabem nele. */
const DUE_SOON_DAYS = 7;
const MAX_DUE = 5;

/** Por quantos dias o painel lembra uma obrigação vencida e sem registro. */
const PAST_DUE_DAYS = 30;

export default async function PanelPage() {
  const { me, companies, isOwner, capabilities } = await requireWorkspace();
  return (
    <>
      <h1 className="text-3xl font-bold wrap-anywhere">Olá, {me.name}</h1>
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
  const [cashFlow, result, open, revenue, obligations] = await Promise.all([
    getCashFlow(company.id, month),
    getResult(company.id, month),
    getTitles(company.id),
    fiscal ? getGrossRevenue(company.id, Number(today.slice(0, 4))) : null,
    fiscal ? getOpenObligations(company.id, today) : [],
  ]);
  if (!cashFlow || !result || !open) return null;
  if (cashFlow.accounts.length + result.categories.length + open.titles.length === 0) {
    return (
      <Notice
        title="Seu painel ainda está vazio"
        href="/financeiro/cadastros"
        action="Cadastrar contas e categorias"
      >
        Cadastre onde o dinheiro da empresa fica e as categorias de receitas e despesas. Os resumos
        aparecem aqui conforme você lança.
      </Notice>
    );
  }

  const due = open.titles.filter(({ dueDate }) => dueDate <= addDays(today, DUE_SOON_DAYS));
  const meiLimit = revenue?.meiLimit;
  return (
    <>
      {meiLimit && meiLimit.status !== 'WITHIN' && (
        <Notice title={limitHeadline(meiLimit)} href="/fiscal" action="Ver limite do MEI">
          O limite deste ano é {formatReais(meiLimit.amount)}.
        </Notice>
      )}
      <Section
        id="caixa"
        title={`Dinheiro em ${formatMonth(month)}`}
        href="/financeiro/fluxo"
        action="Ver fluxo de caixa"
      >
        <Totals
          items={{
            'Saldo das contas': cashFlow.total.closing,
            Recebido: cashFlow.total.income,
            Pago: cashFlow.total.expense,
          }}
        />
      </Section>
      <Section
        id="resultado"
        title={`Vendas e compras de ${formatMonth(month)}`}
        href="/financeiro/resultado"
        action="Ver resultado por categoria"
      >
        <Totals
          items={{ Receitas: result.income, Despesas: result.expense, Resultado: result.result }}
        />
        <p className="text-sm">Pela data da venda ou da compra, mesmo que ainda não paga.</p>
      </Section>
      {obligations.length > 0 && (
        <Section
          id="obrigacoes"
          title="Obrigações do MEI"
          href="/fiscal/obrigacoes"
          action="Ver obrigações"
        >
          <ul className="flex flex-col divide-y divide-areia">
            {obligations.map((item) => (
              <li key={`${item.obligation}-${item.period}`} className="py-3">
                <p>{obligationName(item)}</p>
                <p className={item.dueDate < today ? 'text-sm font-medium' : 'text-sm'}>
                  {item.dueDate < today
                    ? `Venceu em ${formatDate(item.dueDate)} e está sem registro`
                    : `Vence em ${formatDate(item.dueDate)}`}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section
        id="aberto"
        title="Em aberto"
        href="/financeiro/titulos"
        action="Ver tudo a pagar e a receber"
      >
        <Totals items={{ 'Falta receber': open.receivable, 'Falta pagar': open.payable }} />
        {due.length > 0 ? (
          <>
            <h3 className="font-semibold">Vencidos e a vencer em {DUE_SOON_DAYS} dias</h3>
            <ul className="flex flex-col divide-y divide-areia">
              {due.slice(0, MAX_DUE).map((title) => (
                <DueItem key={title.id} title={title} today={today} />
              ))}
            </ul>
            {due.length > MAX_DUE && <p>E mais {due.length - MAX_DUE}.</p>}
          </>
        ) : (
          <p>Nada vencido nem a vencer em {DUE_SOON_DAYS} dias.</p>
        )}
      </Section>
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

function DueItem({ title, today }: { title: Title; today: string }) {
  const { kind, description, openAmount, dueDate } = title;
  return (
    <li className="flex flex-wrap justify-between gap-x-4 py-3 wrap-anywhere">
      <div>
        <p>{description}</p>
        <p className={dueDate < today ? 'text-sm font-medium' : 'text-sm'}>
          {dueDate < today ? 'Venceu' : 'Vence'} em {formatDate(dueDate)}
        </p>
      </div>
      <p>
        {formatReais(openAmount)} a {kind === 'EXPENSE' ? 'pagar' : 'receber'}
      </p>
    </li>
  );
}

interface LinkedProps {
  title: string;
  href: string;
  action: string;
  children: ReactNode;
}

function Section({ id, title, href, action, children }: LinkedProps & { id: string }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
      <Link href={href} className={`${linkClass} self-start`}>
        {action}
      </Link>
    </section>
  );
}

function Notice({ title, href, action, children }: LinkedProps) {
  return (
    <section
      aria-labelledby="aviso"
      className="flex flex-col items-start gap-4 rounded-lg bg-areia p-6"
    >
      <h2 id="aviso" className="text-xl font-semibold">
        {title}
      </h2>
      <p>{children}</p>
      <Link href={href} className={secondaryButtonClass}>
        {action}
      </Link>
    </section>
  );
}
