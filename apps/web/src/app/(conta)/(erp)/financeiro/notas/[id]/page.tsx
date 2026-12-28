import { ReceiptText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Area } from '../../../../../../components/area';
import { PageHeader } from '../../../../../../components/page-header';
import { cardClass, cardTitleClass, linkClass } from '../../../../../../components/ui';
import { formatDate } from '../../../../../../lib/dates';
import { formatReais } from '../../../../../../lib/money';
import { typedAmount } from '../../../../../../lib/quote';
import { getPurchaseInvoice, type PurchaseInvoice } from '../../../../../../lib/session';
import { formatStock } from '../../../../../../lib/stock';
import { stockEntry } from '../../../../../../lib/purchase-invoices';
import { requireWorkspace } from '../../../../../../lib/workspace';
import { invoiceName, InvoiceStatus } from '../status';
import { UndoInvoice } from './undo-invoice';

// Título fixo: um que dependesse da nota sumiria por um instante a cada atualização da tela.
export const metadata: Metadata = { title: 'Nota de compra' };

const SOURCES: Record<PurchaseInvoice['source'], string> = {
  XML: 'Arquivo XML',
  PDF: 'Arquivo PDF',
  PHOTO: 'Foto',
  MANUAL: 'Digitada',
};

export default async function InvoicePage({ params }: PageProps<'/financeiro/notas/[id]'>) {
  const { id } = await params;
  const { companies, isOwner, capabilities } = await requireWorkspace();
  if (!isOwner || !capabilities.includes('FINANCIAL')) {
    return <Area capability="FINANCIAL">{() => null}</Area>;
  }
  for (const company of companies) {
    const invoice = await getPurchaseInvoice(company.id, id);
    if (invoice) return <Invoice companyId={company.id} invoice={invoice} />;
  }
  notFound();
}

function Invoice({ companyId, invoice }: { companyId: string; invoice: PurchaseInvoice }) {
  const { supplier, issueDate, total, source, accessKey, series, items, cancelled } = invoice;
  const name = invoiceName(invoice);
  return (
    <>
      <div className="flex flex-col items-start gap-4">
        <PageHeader
          icon={ReceiptText}
          title={name}
          parent={{ href: '/financeiro/notas', label: 'Notas de compra' }}
        />
        <InvoiceStatus cancelled={cancelled} />
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="itens" className={`${cardClass} flex min-w-0 flex-col gap-3`}>
          <h2 id="itens" className={cardTitleClass}>
            Itens
          </h2>
          <ul className="flex flex-col divide-y divide-areia">
            {items.map((item, index) => (
              <Item key={index} item={item} />
            ))}
          </ul>
        </section>
        <section aria-labelledby="dados" className={`${cardClass} flex min-w-0 flex-col gap-4`}>
          <h2 id="dados" className={cardTitleClass}>
            Dados da nota
          </h2>
          <dl className="flex flex-col gap-3 wrap-anywhere">
            <Data label="Fornecedor">{supplier.name}</Data>
            <Data label="Emitida em">{formatDate(issueDate)}</Data>
            {series && <Data label="Série">{series}</Data>}
            <Data label="Total">{formatReais(total)}</Data>
            <Data label="Importada de">{SOURCES[source]}</Data>
            {accessKey && <Data label="Chave de acesso">{accessKey}</Data>}
          </dl>
          <Links invoice={invoice} />
          {!cancelled && <UndoInvoice companyId={companyId} id={invoice.id} name={name} />}
        </section>
      </div>
    </>
  );
}

const Data = ({ label, children }: { label: string; children: string }) => (
  <div>
    <dt className="text-sm">{label}</dt>
    <dd className="font-medium">{children}</dd>
  </div>
);

function Item({ item }: { item: PurchaseInvoice['items'][number] }) {
  const { description, unit, quantity, unitsEach, total, product } = item;
  const entry = product?.kind === 'PRODUCT' ? stockEntry(quantity, unitsEach, product.unit) : null;
  return (
    <li className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3 wrap-anywhere">
      <div className="min-w-0">
        <p className="font-medium">{description}</p>
        {product ? (
          <p className="text-sm">
            <Link href={`/vendas/produtos/${product.id}`} className={linkClass}>
              {product.name}
            </Link>
            {entry && `: entraram ${formatStock(entry, product.unit)}`}
          </p>
        ) : (
          <p className="text-sm">Só conta no valor</p>
        )}
      </div>
      <p className="text-right">
        {typedAmount(quantity)} {unit}
        <span className="block font-semibold">{formatReais(total)}</span>
      </p>
    </li>
  );
}

/** Onde a nota aparece no resto do sistema. */
function Links({ invoice: { expense, purchaseOrder, cancelled } }: { invoice: PurchaseInvoice }) {
  if (cancelled) {
    return <p>A importação foi desfeita: o estoque e o Financeiro voltaram ao que eram.</p>;
  }
  return (
    <ul className="flex flex-col">
      <li>
        {expense ? (
          <Link
            href={expense.entryId ? '/financeiro' : '/financeiro/titulos'}
            className={`${linkClass} flex min-h-11 items-center`}
          >
            Ver no Financeiro
          </Link>
        ) : (
          'O valor não foi registrado no Financeiro.'
        )}
      </li>
      {purchaseOrder && (
        <li>
          <Link
            href={`/vendas/compras/${purchaseOrder.id}`}
            className={`${linkClass} flex min-h-11 items-center`}
          >
            Ver o pedido de compra {purchaseOrder.number}
          </Link>
        </li>
      )}
    </ul>
  );
}
