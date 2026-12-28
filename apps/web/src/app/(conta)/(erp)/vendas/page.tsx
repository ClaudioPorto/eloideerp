import { CircleCheck, CircleX, Clock, Eye, FileText, Pencil, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../components/area';
import { DataTable } from '../../../../components/data-table';
import { periodFilter } from '../../../../components/filters';
import { PageHeader } from '../../../../components/page-header';
import { RowLink } from '../../../../components/row-button';
import { Stats } from '../../../../components/stats';
import { linkClass, primaryButtonClass } from '../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../lib/dates';
import { formatReais, sumAmounts } from '../../../../lib/money';
import { type Company, getQuotes, type Quote } from '../../../../lib/session';
import { periodsOf, shareOf } from '../../../../lib/table';
import { requireWorkspace } from '../../../../lib/workspace';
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

export default async function QuotesPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader icon={FileText} title="Orçamentos e vendas" parent={{ label: 'Vendas' }}>
        Monte o orçamento e envie ao cliente. Quando ele aprovar, a venda entra sozinha no
        Financeiro.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Quotes key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Quotes({ company }: { company: Company }) {
  const [open, approved, declined] = await Promise.all([
    getQuotes(company.id, 'OPEN'),
    getQuotes(company.id, 'APPROVED'),
    getQuotes(company.id, 'DECLINED'),
  ]);
  const quotes = [...open, ...approved, ...declined].sort((a, b) => b.number - a.number);
  const today = todayInBrazil();
  const totalOf = (items: Quote[]) => formatReais(sumAmounts(items.map(({ total }) => total)));
  return (
    <>
      <Stats
        items={[
          {
            label: 'Total de orçamentos',
            value: String(quotes.length),
            icon: FileText,
            tone: 'neutral',
          },
          {
            label: `Esperando resposta (${open.length})`,
            value: totalOf(open),
            icon: Clock,
            tone: 'warning',
          },
          {
            label: `Aprovados (${approved.length})`,
            value: totalOf(approved),
            share: shareOf(approved.length, quotes.length),
            icon: CircleCheck,
            tone: 'success',
          },
          {
            label: `Recusados (${declined.length})`,
            value: totalOf(declined),
            share: shareOf(declined.length, quotes.length),
            icon: CircleX,
            tone: 'action',
          },
        ]}
      />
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
        action={
          <Link href="/vendas/novo" className={primaryButtonClass}>
            <Plus aria-hidden="true" className="size-5" />
            Novo orçamento
          </Link>
        }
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
    </>
  );
}
