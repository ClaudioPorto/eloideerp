import { Ban, Eye, FilePen, Pencil, Plus, ReceiptText, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { periodFilter } from '../../../../../components/filters';
import { Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { RowLink } from '../../../../../components/row-button';
import { Stats } from '../../../../../components/stats';
import { linkClass, primaryButtonClass } from '../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../lib/dates';
import { documentTitle, KINDS } from '../../../../../lib/fiscal-documents';
import { formatReais, sumAmounts } from '../../../../../lib/money';
import { type Company, getFiscalDocuments } from '../../../../../lib/session';
import { periodsOf } from '../../../../../lib/table';
import { requireWorkspace } from '../../../../../lib/workspace';
import { DocumentStatus } from './status';

export const metadata: Metadata = { title: 'Notas fiscais' };

export default async function FiscalDocumentsPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader
        icon={ReceiptText}
        title="Notas fiscais"
        parent={{ href: '/vendas', label: 'Vendas' }}
      >
        Prepare a nota aqui, emita no portal do governo e guarde a chave. O EloideERP ainda não
        envia a nota ao governo.
      </PageHeader>
      <Area capability={['FINANCIAL', 'FISCAL']}>
        {(company) => <Documents key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Documents({ company }: { company: Company }) {
  const documents = await getFiscalDocuments(company.id);
  const today = todayInBrazil();
  const thisMonth = (date: string | null) => date?.slice(0, 7) === today.slice(0, 7);
  const issued = documents.filter(
    ({ status, issuedOn }) => status === 'ISSUED' && thisMonth(issuedOn),
  );
  const count = (items: unknown[]) => String(items.length);
  return (
    <>
      <Stats
        items={[
          {
            label: 'Emitidas neste mês',
            value: count(issued),
            icon: ReceiptText,
            tone: 'success',
          },
          {
            label: 'Valor emitido no mês',
            value: formatReais(sumAmounts(issued.map(({ total }) => total))),
            icon: Wallet,
            tone: 'neutral',
          },
          {
            label: 'Rascunhos',
            value: count(documents.filter(({ status }) => status === 'DRAFT')),
            icon: FilePen,
            tone: 'warning',
          },
          {
            label: 'Canceladas neste mês',
            value: count(documents.filter(({ cancelledOn }) => thisMonth(cancelledOn))),
            icon: Ban,
            tone: 'action',
          },
        ]}
      />
      <DataTable
        label="Notas fiscais"
        searchLabel="Buscar por número, cliente, item ou chave"
        title="title"
        columns={[
          { key: 'title', label: 'Nota', sorts: true },
          { key: 'kind', label: 'Tipo' },
          { key: 'contact', label: 'Cliente', sorts: true },
          { key: 'date', label: 'Data', sorts: true },
          { key: 'total', label: 'Valor', sorts: true, numeric: true },
          { key: 'situation', label: 'Situação' },
        ]}
        filters={[
          {
            key: 'kind',
            label: 'Tipo',
            all: 'Todos',
            options: Object.fromEntries(
              Object.entries(KINDS).map(([kind, { name }]) => [kind, name]),
            ),
          },
          {
            key: 'situation',
            label: 'Situação',
            all: 'Todas',
            options: { DRAFT: 'Rascunho', ISSUED: 'Emitida', CANCELLED: 'Cancelada' },
          },
          periodFilter('Data'),
        ]}
        action={
          <Link href="/vendas/notas/nova" className={primaryButtonClass}>
            <Plus aria-hidden="true" className="size-5" />
            Preparar nota
          </Link>
        }
        empty="Nenhuma nota fiscal ainda."
        rows={documents.map((document) => {
          const { id, kind, status, contact, total, number, accessKey, items } = document;
          const date = document.issuedOn ?? document.competenceDate;
          const title = documentTitle(document);
          const customer = contact?.name ?? 'Consumidor não identificado';
          return {
            id,
            search: [
              title,
              customer,
              contact?.document,
              accessKey,
              ...items.map(({ description }) => description),
            ].join(' '),
            sort: {
              title: number && Number(number),
              contact: contact?.name ?? null,
              date,
              total: Number(total),
            },
            filters: { kind: [kind], situation: [status], periodo: periodsOf(date, today) },
            cells: {
              title: (
                <Link href={`/vendas/notas/${id}`} className={`${linkClass} inline-block py-1.5`}>
                  {title}
                </Link>
              ),
              kind: <Chip tone={kind === 'NFSE' ? 'neutral' : 'action'}>{KINDS[kind].name}</Chip>,
              contact: customer,
              date: formatDate(date),
              total: formatReais(total),
              situation: <DocumentStatus document={document} />,
            },
            actions: (
              <>
                <RowLink icon={Eye} label="Ver" item={title} href={`/vendas/notas/${id}`} />
                {status === 'DRAFT' && (
                  <RowLink
                    icon={Pencil}
                    label="Editar"
                    item={title}
                    href={`/vendas/notas/${id}/editar`}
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
