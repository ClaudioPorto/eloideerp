'use client';

import { Field, text } from '../../../../components/form';
import { InlineForm } from '../../../../components/inline-form';
import { reverseEntry } from '../../../../lib/financial-client';

interface ReverseEntryProps {
  companyId: string;
  id: string;
  /** Como o leitor de tela identifica o que será estornado. */
  item: string;
  /** O que acontece ao estornar. */
  hint: string;
}

/** Pede o motivo antes de estornar, porque o estorno não pode ser desfeito. */
export function ReverseEntry({ companyId, id, item, hint }: ReverseEntryProps) {
  return (
    <InlineForm
      label="Estornar"
      item={item}
      submitLabel="Confirmar estorno"
      submit={(data) => reverseEntry(companyId, id, text(data, 'reason'))}
    >
      <Field
        label="Motivo do estorno"
        name="reason"
        autoComplete="off"
        autoFocus
        maxLength={140}
        hint={`${hint} Não pode ser desfeito.`}
      />
    </InlineForm>
  );
}
