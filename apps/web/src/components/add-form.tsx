'use client';

import { Plus } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import type { ActionResult } from '../lib/api-client';
import type { SaveAndContinue } from './form';
import { FormDialog } from './form-dialog';
import { primaryButtonClass } from './ui';

interface AddFormProps {
  label: string;
  submitLabel?: string;
  submit: (data: FormData) => Promise<ActionResult>;
  andContinue?: SaveAndContinue;
  children: ReactNode;
}

/** Botão principal da tela, que abre o formulário em uma janela. */
export function AddForm({
  label,
  submitLabel = 'Salvar',
  submit,
  andContinue,
  children,
}: AddFormProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={`${primaryButtonClass} self-start`}
      >
        <Plus aria-hidden="true" className="size-5 shrink-0" />
        {label}
      </button>
      {open && (
        <FormDialog
          title={label}
          submitLabel={submitLabel}
          submit={submit}
          onClose={() => setOpen(false)}
          andContinue={andContinue}
        >
          {children}
        </FormDialog>
      )}
    </>
  );
}
