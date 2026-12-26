import { FileText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { PageHeader } from '../../../../../components/page-header';
import { cardClass, linkClass, secondaryButtonClass } from '../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../lib/dates';
import { formatCnpj, formatDocument } from '../../../../../lib/document';
import { formatReais } from '../../../../../lib/money';
import { formatQuantity, quoteText } from '../../../../../lib/quote';
import {
  type Company,
  getAccounts,
  getCategories,
  getProducts,
  type Quote,
} from '../../../../../lib/session';
import { shortages } from '../../../../../lib/stock';
import { findQuote } from '../find-quote';
import { ShareDocument } from '../share-document';
import { ShortageList } from '../shortage-list';
import { QuoteStatus } from '../status';
import { AnswerButton, ApproveQuote } from './quote-actions';

// Título fixo: um que dependesse do orçamento sumiria por um instante a cada atualização da tela.
export const metadata: Metadata = { title: 'Orçamento' };

const companyName = ({ legalName, establishments }: Company) =>
  establishments[0]?.tradeName ?? legalName;

export default async function QuotePage({ params }: PageProps<'/vendas/[id]'>) {
  const found = await findQuote((await params).id);
  if (!found) return <Area capability="FINANCIAL">{() => null}</Area>;
  const { company, quote } = found;
  const today = todayInBrazil();
  return (
    <>
      <div className="flex flex-col items-start gap-4 print:hidden">
        <PageHeader
          icon={FileText}
          title={`Orçamento ${quote.number}`}
          parent={{ href: '/vendas', label: 'Orçamentos e vendas' }}
        />
        <QuoteStatus quote={quote} today={today} />
      </div>
      <Answer company={company} quote={quote} today={today} />
      <Paper company={company} quote={quote} />
      <div className="flex flex-wrap items-start gap-3 print:hidden">
        <ShareDocument
          to="cliente"
          title={`Orçamento ${quote.number}`}
          text={quoteText(quote, companyName(company))}
        />
        {quote.status === 'OPEN' && (
          <Link href={`/vendas/${quote.id}/editar`} className={secondaryButtonClass}>
            Editar
          </Link>
        )}
        <Link href={`/vendas/novo?de=${quote.id}`} className={secondaryButtonClass}>
          Copiar para um novo
        </Link>
      </div>
    </>
  );
}

interface AnswerProps {
  company: Company;
  quote: Quote;
  today: string;
}

/** O que o cliente respondeu, ou os botões para dizer. */
async function Answer({ company, quote, today }: AnswerProps) {
  const { id, status, sale } = quote;
  if (sale) {
    return (
      <div className="flex flex-col items-start gap-1 rounded-2xl bg-sucesso-claro p-5 print:hidden">
        <p className="font-medium">
          Vendido em {formatDate(sale.date)}.{' '}
          {sale.entryId ? 'Registrado como já recebido.' : 'Registrado para receber depois.'}
        </p>
        <Link
          href={sale.entryId ? `/financeiro?mes=${sale.date.slice(0, 7)}` : '/financeiro/titulos'}
          className={`${linkClass} flex min-h-11 items-center`}
        >
          Ver no Financeiro
        </Link>
      </div>
    );
  }
  if (status === 'DECLINED') {
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl bg-primaria-claro p-5 print:hidden">
        <p>O cliente recusou este orçamento. Se ele mudar de ideia, reabra para continuar.</p>
        <AnswerButton companyId={company.id} quoteId={id} answer="reopen" />
      </div>
    );
  }
  const [accounts, categories, products] = await Promise.all([
    getAccounts(company.id),
    getCategories(company.id),
    getProducts(company.id),
  ]);
  const missing = shortages(
    products,
    quote.items.flatMap(({ productId, quantity }) => (productId ? [{ productId, quantity }] : [])),
  );
  return (
    <section
      aria-labelledby="resposta"
      className={`${cardClass} flex flex-col items-start gap-4 print:hidden`}
    >
      <h2 id="resposta" className="text-lg font-semibold">
        O cliente respondeu?
      </h2>
      {missing.length > 0 && (
        <div className="w-full max-w-md rounded-xl bg-alerta-claro p-4">
          <p className="font-medium">Para atender este pedido, falta no estoque:</p>
          <ShortageList items={missing} search={{ orcamento: id }} />
          <p className="text-sm">Você pode registrar a venda mesmo assim.</p>
        </div>
      )}
      <ApproveQuote
        companyId={company.id}
        quoteId={id}
        accounts={accounts.filter(({ archived }) => !archived)}
        categories={categories.filter(({ archived }) => !archived)}
        today={today}
      />
      <AnswerButton companyId={company.id} quoteId={id} answer="decline" />
    </section>
  );
}

/** O orçamento como o cliente vê. É a única parte que sai na impressão e no PDF. */
function Paper({ company, quote }: { company: Company; quote: Quote }) {
  const { number, contact, items, discount, total, issueDate, validUntil, notes } = quote;
  const cnpj = company.establishments[0]?.cnpj;
  return (
    <article
      aria-label="Orçamento para o cliente"
      className={`${cardClass} flex max-w-3xl flex-col gap-6 wrap-anywhere print:max-w-none print:border-0 print:p-0 print:shadow-none`}
    >
      <header className="flex flex-wrap justify-between gap-x-8 gap-y-3">
        <div>
          <p className="text-xl font-bold">{companyName(company)}</p>
          {cnpj && <p>CNPJ {formatCnpj(cnpj)}</p>}
        </div>
        <div>
          <h2 className="text-xl font-bold">Orçamento {number}</h2>
          <p>Data: {formatDate(issueDate)}</p>
          {validUntil && <p>Válido até {formatDate(validUntil)}</p>}
        </div>
      </header>
      <div>
        <p className="text-sm">Cliente</p>
        <p className="font-semibold">{contact.name}</p>
        {contact.document && (
          <p>
            {contact.document.length === 11 ? 'CPF' : 'CNPJ'} {formatDocument(contact.document)}
          </p>
        )}
      </div>
      <ul className="flex flex-col divide-y divide-areia border-y border-areia">
        {items.map((item, index) => (
          <li
            key={index}
            className="flex flex-wrap justify-between gap-x-6 py-3 break-inside-avoid"
          >
            <div className="min-w-0 flex-1 basis-40">
              <p className="font-medium">{item.description}</p>
              <p className="text-sm">
                {formatQuantity(item.quantity)} × {formatReais(item.unitPrice)}
              </p>
            </div>
            <p className="font-medium">{formatReais(item.total)}</p>
          </li>
        ))}
      </ul>
      <div className="flex flex-col items-end gap-1 break-inside-avoid">
        {Number(discount) > 0 && <p>Desconto: {formatReais(discount)}</p>}
        <p className="text-xl font-bold">Total: {formatReais(total)}</p>
      </div>
      {notes && (
        <div className="break-inside-avoid">
          <p className="text-sm">Observações</p>
          <p className="whitespace-pre-line">{notes}</p>
        </div>
      )}
    </article>
  );
}
