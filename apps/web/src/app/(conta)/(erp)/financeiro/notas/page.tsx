import { Eye, Plus, ReceiptText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { choicesOf, periodFilter } from '../../../../../components/filters';
import { PageHeader } from '../../../../../components/page-header';
import { RowLink } from '../../../../../components/row-button';
import { linkClass, primaryButtonClass } from '../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../lib/dates';
import { formatReais, toCents } from '../../../../../lib/money';
import { type Company, getPurchaseInvoices } from '../../../../../lib/session';
import { periodsOf } from '../../../../../lib/table';
import { requireWorkspace } from '../../../../../lib/workspace';
import { invoiceName, InvoiceStatus } from './status';

export const metadata: Metadata = { title: 'Notas de compra' };

export default async function PurchaseInvoicesPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader
        icon={ReceiptText}
        title="Notas de compra"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      >
        Importe a nota do fornecedor: o sistema cadastra o que falta, soma no estoque e lança o que
        você tem a pagar.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Invoices key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Invoices({ company }: { company: Company }) {
  const invoices = await getPurchaseInvoices(company.id);
  const today = todayInBrazil();
  return (
    <DataTable
      label="Notas de compra"
      searchLabel="Buscar por número, fornecedor ou item"
      title="number"
      columns={[
        { key: 'number', label: 'Nota', sorts: true },
        { key: 'supplier', label: 'Fornecedor', sorts: true },
        { key: 'date', label: 'Emitida em', sorts: true },
        { key: 'items', label: 'Itens', numeric: true, wide: true },
        { key: 'total', label: 'Valor', numeric: true, sorts: true },
        { key: 'status', label: 'Situação' },
      ]}
      filters={[
        {
          key: 'supplier',
          label: 'Fornecedor',
          all: 'Todos',
          options: choicesOf(invoices.map(({ supplier }) => supplier)),
        },
        {
          key: 'status',
          label: 'Situação',
          all: 'Todas',
          options: { importada: 'Importadas', desfeita: 'Desfeitas' },
        },
        periodFilter('Emitida em'),
      ]}
      action={
        <Link href="/financeiro/notas/importar" className={primaryButtonClass}>
          <Plus aria-hidden="true" className="size-5" />
          Importar nota
        </Link>
      }
      empty="Nenhuma nota importada ainda. Você pode usar o XML, o PDF ou uma foto da nota."
      rows={invoices.map((invoice) => {
        const { id, number, supplier, issueDate, items, total, cancelled } = invoice;
        const href = `/financeiro/notas/${id}`;
        return {
          id,
          search: `${invoiceName(invoice)} ${supplier.name} ${items
            .map(({ description, product }) => `${description} ${product?.name ?? ''}`)
            .join(' ')}`,
          sort: {
            number: number && /^\d+$/.test(number) ? Number(number) : null,
            supplier: supplier.name,
            date: issueDate,
            total: Number(toCents(total)),
          },
          filters: {
            supplier: [supplier.id],
            status: [cancelled ? 'desfeita' : 'importada'],
            periodo: periodsOf(issueDate, today),
          },
          cells: {
            number: (
              <Link href={href} className={`${linkClass} inline-block py-1.5`}>
                {invoiceName(invoice)}
              </Link>
            ),
            supplier: supplier.name,
            date: formatDate(issueDate),
            items: items.length,
            total: formatReais(total),
            status: <InvoiceStatus cancelled={cancelled} />,
          },
          actions: (
            <RowLink
              icon={Eye}
              label="Ver"
              item={`${invoiceName(invoice)} de ${supplier.name}`}
              href={href}
            />
          ),
        };
      })}
    />
  );
}
