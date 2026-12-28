'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Field, text } from '../../../../../../components/form';
import { FormDialog } from '../../../../../../components/form-dialog';
import { InlineForm } from '../../../../../../components/inline-form';
import { primaryButtonClass } from '../../../../../../components/ui';
import {
  discardFiscalDocument,
  recordCancellation,
  recordIssue,
} from '../../../../../../lib/fiscal-client';
import { documentTitle } from '../../../../../../lib/fiscal-documents';
import type { FiscalDocument } from '../../../../../../lib/session';

interface Target {
  companyId: string;
  document: FiscalDocument;
  today: string;
}

/** Guarda a chave da nota emitida no portal ou corrige a que está guardada. */
export function RecordIssue({ companyId, document, today }: Target) {
  const [open, setOpen] = useState(false);
  const { id, kind, accessKey, issuedOn } = document;
  const submit = (data: FormData) =>
    recordIssue(companyId, id, {
      accessKey: text(data, 'accessKey'),
      issuedOn: text(data, 'issuedOn'),
    });
  const fields = (
    <>
      <Field
        label="Chave de acesso"
        name="accessKey"
        autoComplete="off"
        maxLength={100}
        defaultValue={accessKey ?? ''}
        hint={`Tem ${kind === 'NFSE' ? 50 : 44} posições. O número da nota sai dela.`}
      />
      <Field
        label="Dia da emissão"
        name="issuedOn"
        type="date"
        autoComplete="off"
        max={today}
        defaultValue={issuedOn ?? today}
      />
    </>
  );
  if (accessKey) {
    return (
      <InlineForm
        label="Corrigir chave"
        item={`da ${documentTitle(document)}`}
        submitLabel="Salvar"
        submit={submit}
      >
        {fields}
      </InlineForm>
    );
  }
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={primaryButtonClass}
      >
        Já emiti: registrar chave
      </button>
      {open && (
        <FormDialog
          title="Registrar nota emitida"
          submitLabel="Registrar"
          submit={submit}
          onClose={() => setOpen(false)}
        >
          {fields}
        </FormDialog>
      )}
    </>
  );
}

export function CancelDocument({ companyId, document, today }: Target) {
  const { id, cancelledOn, issuedOn } = document;
  const item = `da ${documentTitle(document)}`;
  if (cancelledOn) {
    return (
      <InlineForm
        key="desfazer"
        label="Desfazer cancelamento"
        item={item}
        submitLabel="Confirmar"
        submit={() => recordCancellation(companyId, id, null)}
      >
        <p>A nota volta a aparecer como emitida aqui. Nada muda no governo.</p>
      </InlineForm>
    );
  }
  return (
    <InlineForm
      key="cancelar"
      label="Registrar cancelamento"
      item={item}
      submitLabel="Registrar"
      submit={(data) => recordCancellation(companyId, id, text(data, 'cancelledOn'))}
    >
      <p>Cancele antes no portal do governo. Aqui, só fica o registro.</p>
      <Field
        label="Dia do cancelamento"
        name="cancelledOn"
        type="date"
        autoComplete="off"
        min={issuedOn ?? undefined}
        max={today}
        defaultValue={today}
      />
    </InlineForm>
  );
}

export function DiscardDraft({ companyId, document }: Target) {
  const router = useRouter();
  return (
    <InlineForm
      label="Descartar"
      item="rascunho"
      submitLabel="Confirmar"
      submit={async () => {
        const result = await discardFiscalDocument(companyId, document.id);
        if (result.ok) router.push('/vendas/notas');
        return result;
      }}
    >
      <p>O rascunho some da lista e não volta. Nada muda no governo nem no Financeiro.</p>
    </InlineForm>
  );
}
