import {
  CircleAlert,
  CircleCheck,
  Copy,
  ExternalLink,
  FileText,
  Landmark,
  ListChecks,
  ReceiptText,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Area } from '../../../../../../components/area';
import { Columns } from '../../../../../../components/columns';
import { PageHeader } from '../../../../../../components/page-header';
import { Panel } from '../../../../../../components/panel';
import { linkClass, secondaryButtonClass } from '../../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../../lib/dates';
import { formatDocument } from '../../../../../../lib/document';
import {
  documentTitle,
  emitterFields,
  formatAccessKey,
  formatServiceCode,
  KINDS,
  PENDING_TEXT,
} from '../../../../../../lib/fiscal-documents';
import { formatReais } from '../../../../../../lib/money';
import { formatQuantity } from '../../../../../../lib/quote';
import { type FiscalDocument, getContacts } from '../../../../../../lib/session';
import { findDocument } from '../find-document';
import { DocumentStatus } from '../status';
import { CopyButton } from './copy-button';
import { CancelDocument, DiscardDraft, RecordIssue } from './document-actions';

// Título fixo: um que dependesse da nota sumiria por um instante a cada atualização da tela.
export const metadata: Metadata = { title: 'Nota fiscal' };

const NATIONAL_EMITTER = 'https://www.nfse.gov.br/EmissorNacional';

export default async function DocumentPage({ params }: PageProps<'/vendas/notas/[id]'>) {
  const found = await findDocument((await params).id);
  if (!found) return <Area capability={['FINANCIAL', 'FISCAL']}>{() => null}</Area>;
  const { company, document } = found;
  const target = { companyId: company.id, document, today: todayInBrazil() };
  const { status, pending } = document;
  return (
    <>
      <div className="flex flex-col items-start gap-4">
        <PageHeader
          icon={ReceiptText}
          title={documentTitle(document)}
          parent={{ href: '/vendas/notas', label: 'Notas fiscais' }}
        >
          {KINDS[document.kind].use}.
        </PageHeader>
        <DocumentStatus document={document} />
      </div>
      <Columns
        layout="form"
        aside={
          status === 'DRAFT' ? (
            <Panel icon={ListChecks} title="Para emitir">
              <ul className="flex flex-col gap-2">
                {pending.map((item) => (
                  <li key={item} className="flex gap-2">
                    <CircleAlert
                      aria-hidden="true"
                      className="mt-0.5 size-5 shrink-0 text-alerta"
                    />
                    {PENDING_TEXT[item]}
                  </li>
                ))}
                {pending.length === 0 && (
                  <li className="flex gap-2">
                    <CircleCheck
                      aria-hidden="true"
                      className="mt-0.5 size-5 shrink-0 text-sucesso"
                    />
                    Nada falta no que conferimos aqui.
                  </li>
                )}
              </ul>
              <Steps kind={document.kind} />
              <RecordIssue {...target} />
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <Link href={`/vendas/notas/${document.id}/editar`} className={secondaryButtonClass}>
                  Editar
                </Link>
                <DiscardDraft {...target} />
              </div>
            </Panel>
          ) : (
            <Panel icon={Landmark} title="Nota no governo">
              <dl className="flex flex-col gap-3">
                <Item label="Número">{document.number}</Item>
                <Item label="Emitida em">{formatDate(document.issuedOn!)}</Item>
                {document.cancelledOn && (
                  <Item label="Cancelada em">{formatDate(document.cancelledOn)}</Item>
                )}
                <Item label="Chave de acesso">
                  <span className="font-mono text-sm">{formatAccessKey(document.accessKey!)}</span>
                </Item>
              </dl>
              <CopyButton label="Copiar" item="chave de acesso" value={document.accessKey!} />
              <p className="text-sm">
                Estes dados são os que você registrou. O EloideERP não consulta o governo.
              </p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                {status === 'ISSUED' && <RecordIssue {...target} />}
                <CancelDocument {...target} />
              </div>
            </Panel>
          )
        }
      >
        <Content document={document} />
        {status === 'DRAFT' && <EmitterData companyId={company.id} document={document} />}
      </Columns>
    </>
  );
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

function Steps({ kind }: { kind: FiscalDocument['kind'] }) {
  return (
    <ol className="flex list-decimal flex-col gap-2 pl-5">
      <li>
        {kind === 'NFSE' ? (
          <>
            Entre no{' '}
            <a
              href={NATIONAL_EMITTER}
              target="_blank"
              rel="noreferrer"
              className={`${linkClass} inline-flex items-center gap-1`}
            >
              Emissor Nacional
              <ExternalLink aria-hidden="true" className="size-4" />
              <span className="sr-only">(abre em outra aba)</span>
            </a>
            , que é gratuito, com a sua conta gov.br.
          </>
        ) : (
          'Abra o emissor que você usa: o aplicativo Nota Fiscal Fácil ou o da SEFAZ do seu estado. Ele também pede dados que não estão aqui, como o NCM.'
        )}
      </li>
      <li>Copie os dados desta tela e emita a nota.</li>
      <li>Volte e registre a chave de acesso que está nela.</li>
    </ol>
  );
}

function Content({ document }: { document: FiscalDocument }) {
  const { contact, competenceDate, serviceCode, items, discount, total, notes, quoteId } = document;
  return (
    <Panel icon={FileText} title="Conferência">
      <dl className="grid w-full gap-3 sm:grid-cols-2">
        <Item label="Cliente">
          {contact?.name ?? 'Consumidor não identificado'}
          {contact?.document && (
            <span className="block font-normal">{formatDocument(contact.document)}</span>
          )}
        </Item>
        <Item label={document.kind === 'NFSE' ? 'Dia do serviço' : 'Dia da venda'}>
          {formatDate(competenceDate)}
        </Item>
        {serviceCode && <Item label="Código do serviço">{formatServiceCode(serviceCode)}</Item>}
      </dl>
      <ul className="flex w-full flex-col divide-y divide-areia border-y border-areia">
        {items.map((item, index) => (
          <li key={index} className="flex flex-wrap justify-between gap-x-6 py-3">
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
      <div className="flex w-full flex-col items-end gap-1">
        {Number(discount) > 0 && <p>Desconto: {formatReais(discount)}</p>}
        <p className="text-xl font-bold">Total: {formatReais(total)}</p>
      </div>
      {notes && (
        <div>
          <p className="text-sm">Informações complementares</p>
          <p className="whitespace-pre-line">{notes}</p>
        </div>
      )}
      {quoteId && (
        <Link href={`/vendas/${quoteId}`} className={`${linkClass} flex min-h-11 items-center`}>
          Ver o orçamento desta venda
        </Link>
      )}
    </Panel>
  );
}

async function EmitterData({
  companyId,
  document,
}: {
  companyId: string;
  document: FiscalDocument;
}) {
  const contacts = await getContacts(companyId);
  const contact = contacts.find(({ id }) => id === document.contact?.id);
  return (
    <Panel icon={Copy} title="Dados para copiar">
      <dl className="flex w-full flex-col divide-y divide-areia">
        {emitterFields(document, contact).map(({ label, value }) => (
          <div
            key={label}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-2"
          >
            <dt className="text-sm">{label}</dt>
            <dd className="font-medium whitespace-pre-line">{value}</dd>
            <dd className="col-start-2 row-span-2 row-start-1">
              <CopyButton label="Copiar" item={label} value={value} />
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
