'use client';

import { Camera, FileUp, Keyboard, Lightbulb, LoaderCircle, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { Columns } from '../../../../../../components/columns';
import { Panel } from '../../../../../../components/panel';
import {
  cardClass,
  cardTitleClass,
  linkClass,
  secondaryButtonClass,
} from '../../../../../../components/ui';
import { formatDocument } from '../../../../../../lib/document';
import {
  emptyInvoice,
  type ReadInvoice,
  UnreadableInvoiceError,
} from '../../../../../../lib/invoice-reader/types';
import type {
  Contact,
  Product,
  PurchaseInvoice,
  PurchaseOrder,
} from '../../../../../../lib/session';
import type { PurchaseOptions } from '../../purchase-fields';
import { ReviewForm } from './review-form';

export interface ImportOptions extends PurchaseOptions {
  companyId: string;
  /** Só os ativos. */
  contacts: Contact[];
  products: Product[];
  /** Só os que ainda não chegaram. */
  orders: PurchaseOrder[];
  /** Todas, da mais nova para a mais antiga. */
  invoices: PurchaseInvoice[];
  today: string;
}

interface ImportInvoiceProps extends ImportOptions {
  /** CNPJ da empresa, para reconhecer uma nota de venda. */
  ownDocuments: string[];
}

interface Reading {
  source: PurchaseInvoice['source'];
  read: ReadInvoice;
}

/** Lê a nota no próprio aparelho e abre a conferência. */
export function ImportInvoice({ ownDocuments, ...options }: ImportInvoiceProps) {
  const [progress, setProgress] = useState<string>();
  const [problem, setProblem] = useState<ReactNode>();
  const [reading, setReading] = useState<Reading>();

  async function open(file: File | undefined) {
    if (!file) return;
    setProblem(undefined);
    setProgress('Abrindo o arquivo…');
    try {
      // Só quem importa uma nota baixa o leitor.
      const { readInvoiceFile } = await import('../../../../../../lib/invoice-reader/browser');
      const { source, invoice } = await readInvoiceFile(file, setProgress);
      const refusal = refuse(invoice);
      if (refusal) setProblem(refusal);
      else setReading({ source, read: withWarnings(invoice) });
    } catch (error) {
      setProblem(
        error instanceof UnreadableInvoiceError
          ? error.message
          : 'Não foi possível ler este arquivo. Tente de novo ou digite a nota.',
      );
    } finally {
      setProgress(undefined);
    }
  }

  /** O que não deve entrar como compra. */
  function refuse({ accessKey, supplier }: ReadInvoice): ReactNode {
    if (supplier.document && ownDocuments.includes(supplier.document)) {
      return 'Esta nota foi emitida pela sua empresa: ela é uma venda, e não uma compra.';
    }
    const repeated = options.invoices.find(
      (invoice) => accessKey && invoice.accessKey === accessKey && !invoice.cancelled,
    );
    return (
      repeated && (
        <>
          Esta nota já foi importada.{' '}
          <Link href={`/financeiro/notas/${repeated.id}`} className={linkClass}>
            Ver a nota
          </Link>
        </>
      )
    );
  }

  function withWarnings(invoice: ReadInvoice): ReadInvoice {
    const { recipient, warnings } = invoice;
    if (!recipient || ownDocuments.includes(recipient)) return invoice;
    const kind = recipient.length === 11 ? 'CPF' : 'CNPJ';
    const warning = `Esta nota foi emitida para o ${kind} ${formatDocument(recipient)}, e não para o CNPJ da sua empresa.`;
    return { ...invoice, warnings: [warning, ...warnings] };
  }

  if (reading) {
    return <ReviewForm {...options} {...reading} onRestart={() => setReading(undefined)} />;
  }
  return (
    <Columns
      layout="form"
      aside={
        <Panel icon={Lightbulb} title="Qual é o melhor?">
          {' '}
          <p>
            <strong>XML</strong>: vem completo e sem erro. O fornecedor costuma mandar por e-mail.
          </p>
          <p>
            <strong>PDF</strong>: funciona bem quando é o original, e não uma cópia digitalizada.
          </p>
          <p>
            <strong>Foto</strong>: pode trocar letras e números. Confira com calma.
          </p>
          <p className="flex items-start gap-2 text-sm">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-sucesso" />
            <span>
              A nota é lida no seu aparelho. O arquivo não é enviado nem guardado: só vai para o
              sistema o que você confirmar.
            </span>
          </p>
        </Panel>
      }
    >
      <section
        aria-labelledby="escolher"
        className={`${cardClass} flex flex-col gap-4`}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (!progress) void open(event.dataTransfer.files[0]);
        }}
      >
        <h2 id="escolher" className={cardTitleClass}>
          Como está a sua nota?
        </h2>
        <p role="alert" className="font-medium text-acao empty:hidden">
          {problem}
        </p>
        <p role="status" className="flex items-center gap-2 font-medium empty:hidden">
          {progress && (
            <>
              <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />
              {progress}
            </>
          )}
        </p>
        {!progress && (
          <div className="grid gap-3 sm:grid-cols-2">
            <FileChoice
              icon={FileUp}
              label="Escolher arquivo"
              hint="XML, PDF ou uma foto que já está no aparelho"
              accept=".xml,.pdf,text/xml,application/xml,application/pdf,image/*"
              onChoose={open}
            />
            <FileChoice
              icon={Camera}
              label="Tirar foto"
              hint="Da nota ou do cupom, em um lugar claro"
              accept="image/*"
              camera
              onChoose={open}
            />
            <button
              type="button"
              onClick={() => setReading({ source: 'MANUAL', read: emptyInvoice() })}
              className={choiceClass}
            >
              <ChoiceText icon={Keyboard} label="Digitar a nota" hint="Se não tiver o arquivo" />
            </button>
          </div>
        )}
      </section>
    </Columns>
  );
}

const choiceClass =
  'flex min-h-20 w-full cursor-pointer items-start gap-3 rounded-xl border border-primaria/60 bg-white p-4 text-left transition-colors hover:bg-primaria-claro has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-acao';

interface ChoiceTextProps {
  icon: typeof FileUp;
  label: string;
  hint: string;
}

const ChoiceText = ({ icon: Icon, label, hint }: ChoiceTextProps) => (
  <>
    <Icon aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-acao" strokeWidth={1.75} />
    <span className="flex min-w-0 flex-col">
      <span className="font-semibold">{label}</span>
      <span className="text-sm">{hint}</span>
    </span>
  </>
);

interface FileChoiceProps extends ChoiceTextProps {
  accept: string;
  /** Abre a câmera de trás. No computador, sem câmera, a opção não aparece. */
  camera?: boolean;
  onChoose: (file: File | undefined) => Promise<void>;
}

function FileChoice({ accept, camera = false, onChoose, ...text }: FileChoiceProps) {
  return (
    <label className={`${choiceClass} relative ${camera ? 'pointer-fine:hidden' : ''}`}>
      <input
        type="file"
        accept={accept}
        capture={camera ? 'environment' : undefined}
        onChange={({ target }) => {
          void onChoose(target.files?.[0]);
          // O mesmo arquivo pode ser escolhido de novo.
          target.value = '';
        }}
        className="sr-only"
      />
      <ChoiceText {...text} />
    </label>
  );
}

export const RestartButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" onClick={onClick} className={`${secondaryButtonClass} self-start`}>
    Escolher outra nota
  </button>
);
