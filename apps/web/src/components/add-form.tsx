'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import type { ActionResult } from '../lib/api-client';
import { Form } from './form';
import { secondaryButtonClass } from './ui';

interface AddFormProps {
  label: string;
  submit: (data: FormData) => Promise<ActionResult>;
  children: ReactNode;
}

/** Botão que abre o formulário. Ao salvar, o formulário fecha e a lista é atualizada. */
export function AddForm({ label, submit, children }: AddFormProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex w-full max-w-md flex-col items-start gap-4">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={secondaryButtonClass}
      >
        {label}
      </button>
      {open && (
        <div className="w-full">
          <Form
            submitLabel="Salvar"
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
