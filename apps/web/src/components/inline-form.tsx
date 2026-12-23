'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import type { ActionResult } from '../lib/api-client';
import { Form } from './form';
import { linkClass } from './ui';

interface InlineFormProps {
  label: string;
  /** Nome do item, para o leitor de tela distinguir botões iguais. */
  item: string;
  submitLabel: string;
  submit: (data: FormData) => Promise<ActionResult>;
  children: ReactNode;
}

/** Ação de um item da lista que abre um formulário antes de acontecer. */
export function InlineForm({ label, item, submitLabel, submit, children }: InlineFormProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex max-w-md flex-col items-start gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${label} ${item}`}
        onClick={() => setOpen(!open)}
        className={`${linkClass} min-h-11`}
      >
        {label}
      </button>
      {open && (
        <div className="w-full">
          <Form
            submitLabel={submitLabel}
            submit={submit}
            onSuccess={() => {
              setOpen(false);
              router.refresh();
            }}
          >
            {children}
          </Form>
        </div>
      )}
    </div>
  );
}
