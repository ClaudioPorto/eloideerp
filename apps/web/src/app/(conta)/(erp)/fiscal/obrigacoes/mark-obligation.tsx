'use client';

import { Field, text } from '../../../../../components/form';
import { InlineForm } from '../../../../../components/inline-form';
import { markObligations } from '../../../../../lib/fiscal-client';
import { obligationName } from '../../../../../lib/obligations';
import type { Obligation } from '../../../../../lib/session';

interface MarkObligationProps {
  companyId: string;
  item: Obligation;
  today: string;
}

export function MarkObligation({ companyId, item, today }: MarkObligationProps) {
  const isPayment = item.obligation === 'DAS';
  const label = isPayment ? 'Registrar pagamento' : 'Registrar entrega';
  return item.doneOn ? (
    <InlineForm
      key="desfazer"
      label="Desfazer registro"
      look="reverse"
      item={`de ${obligationName(item)}`}
      submitLabel="Confirmar"
      submit={() => markObligations(companyId, [item], () => null)}
    >
      <p>Volta a ficar em aberto aqui. Nada muda na Receita Federal.</p>
    </InlineForm>
  ) : (
    <InlineForm
      key="registrar"
      label={label}
      look="button"
      item={`de ${obligationName(item)}`}
      submitLabel="Salvar"
      submit={(data) => markObligations(companyId, [item], () => text(data, 'doneOn'))}
    >
      <Field
        label={isPayment ? 'Dia do pagamento' : 'Dia da entrega'}
        name="doneOn"
        type="date"
        max={today}
        defaultValue={today}
      />
    </InlineForm>
  );
}
