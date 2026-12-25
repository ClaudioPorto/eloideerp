'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import type { ActionResult } from '../lib/api-client';
import { Form } from './form';
import { linkClass } from './ui';

interface RegistryActionsProps {
  name: string;
  archived: boolean;
  /** Nome do botão que abre o formulário, como "Renomear". */
  editLabel: string;
  submitLabel: string;
  submit: (data: FormData) => Promise<ActionResult>;
  archive: (archived: boolean) => Promise<ActionResult>;
  children: ReactNode;
}

/** Muda, arquiva ou reativa um cadastro da lista. */
export function RegistryActions({
  name,
  archived,
  editLabel,
  submitLabel,
  submit,
  archive,
  children,
}: RegistryActionsProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const buttonClass = `${linkClass} min-h-11 disabled:opacity-60`;

  async function toggleArchived() {
    setPending(true);
    setError(undefined);
    const result = await archive(!archived);
    setPending(false);
    if (result.ok) router.refresh();
    else setError(result.message);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-6">
        <button
          type="button"
          aria-expanded={editing}
          aria-label={`${editLabel} ${name}`}
          onClick={() => setEditing(!editing)}
          className={buttonClass}
        >
          {editLabel}
        </button>
        <button
          type="button"
          disabled={pending}
          aria-label={`${archived ? 'Reativar' : 'Arquivar'} ${name}`}
          onClick={toggleArchived}
          className={buttonClass}
        >
          {archived ? 'Reativar' : 'Arquivar'}
        </button>
      </div>
      <p role="alert" className="font-medium empty:hidden">
        {error}
      </p>
      {editing && (
        <Form
          submitLabel={submitLabel}
          submit={submit}
          onSuccess={() => {
            setEditing(false);
            router.refresh();
          }}
        >
          {children}
        </Form>
      )}
    </div>
  );
}
