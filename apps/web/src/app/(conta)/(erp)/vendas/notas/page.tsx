import { Ban, Eye, FilePen, Pencil, Plus, ReceiptText, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { Columns } from '../../../../../components/columns';
import { DataTable } from '../../../../../components/data-table';
import { periodFilter } from '../../../../../components/filters';
import { Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { Panel } from '../../../../../components/panel';
import { RowLink } from '../../../../../components/row-button';
import { Stats } from '../../../../../components/stats';
import { Tip } from '../../../../../components/tip';
import { linkClass, primaryButtonClass } from '../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../lib/dates';
import { documentTitle, KINDS } from '../../../../../lib/fiscal-documents';
import { formatReais, sumAmounts } from '../../../../../lib/money';
import { type Company, type FiscalDocument, getFiscalDocuments } from '../../../../../lib/session';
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

const MAX_DRAFTS = 5;

const customerOf = ({ contact }: FiscalDocument) => contact?.name ?? 'Consumidor não identificado';

async function Documents({ company }: { company: Company }) {
  const documents = await getFiscalDocuments(company.id);
  const today = todayInBrazil();
  const thisMonth = (date: string | null) => date?.slice(0, 7) === today.slice(0, 7);
  const issued = documents.filter(
    ({ status, issuedOn }) => status === 'ISSUED' && thisMonth(issuedOn),
  );
  const drafts = documents.filter(({ status }) => status === 'DRAFT');
  const count = (items: unknown[]) => String(items.length);
  return (
    <Columns
      layout="list"
      aside={
        <>
          <Panel icon={FilePen} title="Rascunhos">
            {drafts.length > 0 ? (
              <ul className="flex flex-col divide-y divide-areia">
                {drafts.slice(0, MAX_DRAFTS).map((document) => (
                  <li
                    key={document.id}
                    className="flex flex-col items-start gap-1 py-2.5 wrap-anywhere first:pt-0 last:pb-0"
                  >
                    <Link href={`/vendas/notas/${document.id}`} className={linkClass}>
                      {KINDS[document.kind].name}: {customerOf(document)}
                    </Link>
                    <span className="font-semibold">{formatReais(document.total)}</span>
                    <DocumentStatus document={document} />
                  </li>
                ))}
              </ul>
            ) : (
              <p>Nenhuma nota esperando.</p>
            )}
            {drafts.length > MAX_DRAFTS && <p>E mais {drafts.length - MAX_DRAFTS}.</p>}
          </Panel>
          <Tip>
            Em um orçamento que já virou venda, use “Preparar nota fiscal”: o cliente, os itens e os
            valores já vêm preenchidos.
          </Tip>
        </>
      }
    >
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
            value: count(drafts),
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
          const customer = customerOf(document);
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
    </Columns>
  );
}
