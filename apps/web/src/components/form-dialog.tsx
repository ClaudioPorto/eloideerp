'use client';

import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import type { ActionResult } from '../lib/api-client';
import { Dialog } from './dialog';
import { Form } from './form';

interface FormDialogProps {
  title: string;
  submitLabel: string;
  submit: (data: FormData) => Promise<ActionResult>;
  onClose: () => void;
  children: ReactNode;
}

/** Formulário em uma janela. Ao salvar, a janela fecha e a tela é atualizada. */
export function FormDialog({ title, submitLabel, submit, onClose, children }: FormDialogProps) {
  const router = useRouter();
  return (
    <Dialog title={title} onClose={onClose}>
      <Form
        submitLabel={submitLabel}
        submit={submit}
        onSuccess={() => {
          onClose();
          router.refresh();
        }}
      >
        {children}
      </Form>
    </Dialog>
  );
}
