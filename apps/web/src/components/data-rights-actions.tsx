'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import type { ActionResult } from '../lib/api-client';
import { cancelDeletion, downloadData, requestDeletion } from '../lib/privacy-client';
import { InlineForm } from './inline-form';
import { primaryButtonClass } from './ui';

export function DownloadButton() {
  const [result, setResult] = useState<ActionResult>();
  const [pending, setPending] = useState(false);

  async function download() {
    setPending(true);
    setResult(undefined);
    setResult(await downloadData());
    setPending(false);
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <button type="button" disabled={pending} onClick={download} className={primaryButtonClass}>
        <Download aria-hidden="true" className="size-5" />
        {pending ? 'Preparando…' : 'Baixar meus dados'}
      </button>
      <p role="status" className="empty:hidden">
        {result?.ok && 'Pronto. O arquivo está nos downloads do seu aparelho.'}
      </p>
      <p role="alert" className="font-medium text-acao empty:hidden">
        {result?.ok === false && result.message}
      </p>
    </div>
  );
}

export function DeletionForm({ requested }: { requested: boolean }) {
  return requested ? (
    <InlineForm
      key="desistir"
      label="Desistir do pedido"
      item="de exclusão"
      submitLabel="Confirmar desistência"
      submit={cancelDeletion}
    >
      <p>Seus dados continuam guardados, e o pedido deixa de valer.</p>
    </InlineForm>
  ) : (
    <InlineForm
      key="pedir"
      label="Pedir a exclusão"
      item="dos meus dados"
      submitLabel="Confirmar pedido"
      submit={requestDeletion}
    >
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" required className="size-6 shrink-0 accent-acao" />
        Já baixei a cópia de que preciso.
      </label>
    </InlineForm>
  );
}
