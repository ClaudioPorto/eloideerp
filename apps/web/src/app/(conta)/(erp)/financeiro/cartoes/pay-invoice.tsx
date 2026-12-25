'use client';

import { Field, SelectField, text } from '../../../../../components/form';
import { InlineForm } from '../../../../../components/inline-form';
import { formatDate } from '../../../../../lib/dates';
import { payInvoice } from '../../../../../lib/financial-client';
import type { Invoice } from '../../../../../lib/invoices';
import { formatReais } from '../../../../../lib/money';
import type { Account } from '../../../../../lib/session';
import { useRequestId } from '../../../../../lib/use-request-id';
import { byId } from '../options';

interface PayInvoiceProps {
  companyId: string;
  invoice: Pick<Invoice, 'card' | 'dueDate' | 'openAmount'>;
  /** Só as contas ativas. */
  accounts: Account[];
  today: string;
}

export function PayInvoice({ companyId, invoice, accounts, today }: PayInvoiceProps) {
  const { card, dueDate, openAmount } = invoice;
  const withRequestId = useRequestId();
  return (
    <InlineForm
      label="Pagar fatura"
      item={`${card.name} de ${formatDate(dueDate)}`}
      submitLabel={`Confirmar pagamento de ${formatReais(openAmount)}`}
      submit={(data) =>
        withRequestId((id) =>
          payInvoice(companyId, card.id, {
            id,
            dueDate,
            accountId: text(data, 'accountId'),
            amount: openAmount,
            paymentDate: text(data, 'paymentDate'),
          }),
        )
      }
    >
      <SelectField label="De onde sai o dinheiro?" name="accountId" options={byId(accounts)} />
      <Field
        label="Data do pagamento"
        name="paymentDate"
        type="date"
        autoComplete="off"
        defaultValue={today}
        max={today}
        hint="Paga a fatura inteira. O saldo só muda agora."
      />
    </InlineForm>
  );
}
