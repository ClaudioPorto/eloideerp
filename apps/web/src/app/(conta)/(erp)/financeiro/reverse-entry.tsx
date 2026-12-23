'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Field, Form, text } from '../../../../components/form';
import { linkClass } from '../../../../components/ui';
import { reverseEntry } from '../../../../lib/financial-client';

interface ReverseEntryProps {
  companyId: string;
  id: string;
  description: string;
}

/** Pede o motivo antes de estornar, porque o estorno não pode ser desfeito. */
export function ReverseEntry({ companyId, id, description }: ReverseEntryProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex max-w-md flex-col items-start gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Estornar ${description}`}
        onClick={() => setOpen(!open)}
        className={`${linkClass} min-h-11`}
      >
        Estornar
      </button>
      {open && (
        <div className="w-full">
          <Form
            submitLabel="Confirmar estorno"
            submit={(data) => reverseEntry(companyId, id, text(data, 'reason'))}
            onSuccess={() => router.refresh()}
          >
            <Field
              label="Motivo do estorno"
              name="reason"
              autoComplete="off"
              autoFocus
              maxLength={140}
              hint="O lançamento sai dos totais e continua na lista. Não pode ser desfeito."
            />
          </Form>
        </div>
      )}
    </div>
  );
}
