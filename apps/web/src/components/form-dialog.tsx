'use client';

import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import type { ActionResult } from '../lib/api-client';
import { Dialog } from './dialog';
import { Form, type SaveAndContinue } from './form';

interface FormDialogProps {
  title: string;
  submitLabel: string;
  submit: (data: FormData) => Promise<ActionResult>;
  onClose: () => void;
  andContinue?: SaveAndContinue;
  children: ReactNode;
}

/** Formulário em uma janela. Ao salvar, a janela fecha e a tela é atualizada. */
export function FormDialog({
  title,
  submitLabel,
  submit,
  onClose,
  andContinue,
  children,
}: FormDialogProps) {
  const router = useRouter();
  const finish = () => {
    onClose();
    router.refresh();
  };
  return (
    <Dialog title={title} onClose={onClose}>
      <Form
        submitLabel={submitLabel}
        submit={submit}
        onSuccess={finish}
        andContinue={
          andContinue && {
            ...andContinue,
            onSuccess: () => {
              finish();
              andContinue.onSuccess();
            },
          }
        }
      >
        {children}
      </Form>
    </Dialog>
  );
}
