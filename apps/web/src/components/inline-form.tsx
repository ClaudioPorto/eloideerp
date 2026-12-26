'use client';

import {
  Ban,
  CircleDollarSign,
  CircleStop,
  ListX,
  type LucideIcon,
  Pencil,
  Undo2,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import type { ActionResult } from '../lib/api-client';
import { FormDialog } from './form-dialog';
import { RowButton } from './row-button';
import { linkClass, rowActionClass } from './ui';

/** Pelo nome, porque um componente de servidor não envia o ícone. */
const ICONS = {
  edit: Pencil,
  amount: CircleDollarSign,
  reverse: Undo2,
  cancel: Ban,
  cancelAll: ListX,
  stop: CircleStop,
} satisfies Record<string, LucideIcon>;

interface InlineFormProps {
  label: string;
  /** Nome do item, para o leitor de tela distinguir botões iguais. */
  item: string;
  /** `button` é a ação principal da linha; um ícone é uma secundária. Sem nada, é um link. */
  look?: keyof typeof ICONS | 'button';
  submitLabel: string;
  submit: (data: FormData) => Promise<ActionResult>;
  children: ReactNode;
}

const DANGER = ['reverse', 'cancel', 'cancelAll', 'stop'];

/** Ação de um item da lista que abre um formulário antes de acontecer. */
export function InlineForm({ label, item, look, submitLabel, submit, children }: InlineFormProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {look && look !== 'button' ? (
        <RowButton
          icon={ICONS[look]}
          label={label}
          item={item}
          tone={DANGER.includes(look) ? 'danger' : 'neutral'}
          onClick={() => setOpen(true)}
        />
      ) : (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={`${label} ${item}`}
          onClick={() => setOpen(true)}
          className={look ? rowActionClass : `${linkClass} min-h-11 self-start`}
        >
          {label}
        </button>
      )}
      {open && (
        <FormDialog
          title={`${label} ${item}`}
          submitLabel={submitLabel}
          submit={submit}
          onClose={() => setOpen(false)}
        >
          {children}
        </FormDialog>
      )}
    </>
  );
}
