'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Field, Form, text } from '../../../../../components/form';
import { linkClass } from '../../../../../components/ui';
import { changeItem, type Resource } from '../../../../../lib/financial-client';

interface ItemActionsProps {
  companyId: string;
  resource: Resource;
  id: string;
  name: string;
  archived: boolean;
}

export function ItemActions({ companyId, resource, id, name, archived }: ItemActionsProps) {
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const buttonClass = `${linkClass} min-h-11 disabled:opacity-60`;

  async function toggleArchived() {
    setPending(true);
    setError(undefined);
    const result = await changeItem(companyId, resource, id, { archived: !archived });
    setPending(false);
    if (result.ok) router.refresh();
    else setError(result.message);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-6">
        <button
          type="button"
          aria-expanded={renaming}
          aria-label={`Renomear ${name}`}
          onClick={() => setRenaming(!renaming)}
          className={buttonClass}
        >
          Renomear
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
      {renaming && (
        <Form
          submitLabel="Salvar nome"
          submit={(data) => changeItem(companyId, resource, id, { name: text(data, 'name') })}
          onSuccess={() => {
            setRenaming(false);
            router.refresh();
          }}
        >
          <Field
            label="Novo nome"
            name="name"
            autoComplete="off"
            autoFocus
            maxLength={60}
            defaultValue={name}
          />
        </Form>
      )}
    </div>
  );
}
