import { FileText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../components/area';
import { PageHeader } from '../../../../components/page-header';
import { cardClass, linkClass, primaryButtonClass } from '../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../lib/dates';
import { formatReais, sumAmounts } from '../../../../lib/money';
import { type Company, getQuotes, type Quote } from '../../../../lib/session';
import { requireWorkspace } from '../../../../lib/workspace';
import { QuoteStatus } from './status';

export const metadata: Metadata = { title: 'Orçamentos e vendas' };

const FILTERS: { name: string | null; status: Quote['status']; label: string; empty: string }[] = [
  {
    name: null,
    status: 'OPEN',
    label: 'Esperando resposta',
    empty: 'Nenhum orçamento esperando resposta.',
  },
  {
    name: 'aprovados',
    status: 'APPROVED',
    label: 'Aprovados',
    empty: 'Nenhum orçamento aprovado ainda.',
  },
  {
    name: 'recusados',
    status: 'DECLINED',
    label: 'Recusados',
    empty: 'Nenhum orçamento recusado.',
  },
];
type Filter = (typeof FILTERS)[number];

export default async function QuotesPage({ searchParams }: PageProps<'/vendas'>) {
  await requireWorkspace();
  const { situacao } = await searchParams;
  const filter = FILTERS.find(({ name }) => name === situacao) ?? FILTERS[0]!;
  return (
    <>
      <PageHeader icon={FileText} title="Orçamentos e vendas">
        Monte o orçamento e envie ao cliente. Quando ele aprovar, a venda entra sozinha no
        Financeiro.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Quotes key={company.id} company={company} filter={filter} />}
      </Area>
    </>
  );
}

async function Quotes({ company, filter }: { company: Company; filter: Filter }) {
  const quotes = await getQuotes(company.id, filter.status);
  const today = todayInBrazil();
  return (
    <>
      <Link href="/vendas/novo" className={`${primaryButtonClass} self-start`}>
        Novo orçamento
      </Link>
      <nav aria-label="Situação">
        <ul className="flex flex-wrap gap-2">
          {FILTERS.map(({ name, label }) => (
            <li key={label}>
              <Link
                href={name ? `/vendas?situacao=${name}` : '/vendas'}
                aria-current={filter.name === name ? 'page' : undefined}
                className="flex min-h-11 items-center rounded-full border border-primaria/40 bg-white px-4 text-sm font-medium aria-[current]:border-primaria aria-[current]:bg-primaria aria-[current]:text-white"
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {quotes.length > 0 ? (
        <>
          <p>
            {quotes.length === 1 ? '1 orçamento' : `${quotes.length} orçamentos`}, somando{' '}
            <strong>{formatReais(sumAmounts(quotes.map(({ total }) => total)))}</strong>
          </p>
          <ul className="grid gap-4 md:grid-cols-2">
            {quotes.map((quote) => (
              <QuoteItem key={quote.id} quote={quote} today={today} />
            ))}
          </ul>
        </>
      ) : (
        <p>{filter.empty}</p>
      )}
    </>
  );
}

function QuoteItem({ quote, today }: { quote: Quote; today: string }) {
  return (
    <li className={`${cardClass} flex flex-col gap-2 wrap-anywhere`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>
          <Link href={`/vendas/${quote.id}`} className={`${linkClass} inline-block py-2`}>
            Orçamento {quote.number}
          </Link>
        </h2>
        <QuoteStatus quote={quote} today={today} />
      </div>
      <p>{quote.contact.name}</p>
      <p className="text-xl font-bold">{formatReais(quote.total)}</p>
      <p className="text-sm">
        {quote.sale
          ? `Vendido em ${formatDate(quote.sale.date)}`
          : `Feito em ${formatDate(quote.issueDate)}${quote.validUntil ? `, vale até ${formatDate(quote.validUntil)}` : ''}`}
      </p>
    </li>
  );
}
