'use client';

import { Field, text } from '../../../../components/form';
import { InlineForm } from '../../../../components/inline-form';
import { type Movement, reverseMovement } from '../../../../lib/financial-client';

interface ReverseMovementProps {
  companyId: string;
  movement: Movement;
  id: string;
  /** Como o leitor de tela identifica o que será estornado. */
  item: string;
  /** O que acontece ao estornar. */
  hint: string;
}

/** Pede o motivo antes de estornar, porque o estorno não pode ser desfeito. */
export function ReverseMovement({ companyId, movement, id, item, hint }: ReverseMovementProps) {
  return (
    <InlineForm
      label="Estornar"
      look="reverse"
      item={item}
      submitLabel="Confirmar estorno"
      submit={(data) => reverseMovement(companyId, movement, id, text(data, 'reason'))}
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
