'use client';

import { Field, text } from '../../../../../components/form';
import { InlineForm } from '../../../../../components/inline-form';
import { formatDate } from '../../../../../lib/dates';
import { changeRecurringAmount, endRecurring } from '../../../../../lib/financial-client';
import { parseReais } from '../../../../../lib/money';
import type { RecurringTitle } from '../../../../../lib/session';
import { INVALID_AMOUNT } from '../options';

interface RecurringActionsProps {
  companyId: string;
  recurring: RecurringTitle;
}

export function RecurringActions({ companyId, recurring }: RecurringActionsProps) {
  const { id, amount, description, nextDate, card, vehicle } = recurring;
  const place = card ? 'Cartões' : 'A pagar e a receber';
  return (
    <>
      <InlineForm
        label="Mudar valor"
        look="amount"
        item={`de ${description}`}
        submitLabel="Salvar valor"
        submit={async (data) => {
          const changed = parseReais(text(data, 'amount'));
          return changed === null ? INVALID_AMOUNT : changeRecurringAmount(companyId, id, changed);
        }}
      >
        <Field
          label="Novo valor (R$)"
          name="amount"
          autoComplete="off"
          autoFocus
          maxLength={24}
          defaultValue={amount.replace('.', ',')}
          hint={`Vale a partir de ${formatDate(nextDate)}. O que já aparece em “${place}” é mudado lá.`}
        />
      </InlineForm>
      <InlineForm
        label="Parar de repetir"
        look="stop"
        item={description}
        submitLabel="Confirmar"
        submit={() => endRecurring(companyId, id)}
      >
        <p>
          Os próximos meses não aparecem mais. O que já venceu e não foi pago continua em aberto.
          {vehicle && ` Ela também sai dos custos do ano de ${vehicle.name}.`} Não pode ser
          desfeito.
        </p>
      </InlineForm>
    </>
  );
}
