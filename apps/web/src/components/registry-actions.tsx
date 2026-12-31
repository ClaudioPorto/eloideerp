'use client';

import { ArchiveRestore, Pencil, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import type { ActionResult } from '../lib/api-client';
import { FormDialog } from './form-dialog';
import { RowButton } from './row-button';

interface RegistryActionsProps {
  name: string;
  archived: boolean;
  /** Nome do botão que abre o formulário, como "Renomear". */
  editLabel: string;
  submitLabel: string;
  submit: (data: FormData) => Promise<ActionResult>;
  /** Sem ela, o cadastro não pode ser arquivado. */
  archive?: ((archived: boolean) => Promise<ActionResult>) | undefined;
  children: ReactNode;
}

/** Muda, arquiva ou reativa um cadastro da lista. Nada é apagado: o histórico depende dele. */
export function RegistryActions({
  name,
  archived,
  editLabel,
  submitLabel,
  submit,
  archive,
  children,
}: RegistryActionsProps) {
  const [open, setOpen] = useState<'edit' | 'archive'>();
  const close = () => setOpen(undefined);
  const archiveLabel = archived ? 'Reativar' : 'Arquivar';
  return (
    <>
      <RowButton icon={Pencil} label={editLabel} item={name} onClick={() => setOpen('edit')} />
      {archive && (
        <RowButton
          icon={archived ? ArchiveRestore : Trash2}
          label={archiveLabel}
          item={name}
          tone={archived ? 'neutral' : 'danger'}
          onClick={() => setOpen('archive')}
        />
      )}
      {open === 'edit' && (
        <FormDialog
          title={`${editLabel} ${name}`}
          submitLabel={submitLabel}
          submit={submit}
          onClose={close}
        >
          {children}
        </FormDialog>
      )}
      {archive && open === 'archive' && (
        <FormDialog
          title={`${archiveLabel} ${name}`}
          submitLabel={archived ? 'Confirmar' : 'Confirmar arquivamento'}
          submit={() => archive(!archived)}
          onClose={close}
        >
          <p>
            {archived
              ? 'Volta a aparecer para escolher nos próximos registros.'
              : 'Deixa de aparecer para escolher nos próximos registros. O que já foi registrado continua guardado, e você pode reativar quando quiser.'}
          </p>
        </FormDialog>
      )}
    </>
  );
}
