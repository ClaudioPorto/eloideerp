'use client';

import { Field, text } from '../../../../../components/form';
import { InlineForm } from '../../../../../components/inline-form';
import { parseReais } from '../../../../../lib/money';
import { RESERVES } from '../../../../../lib/owner-pay';
import { typedAmount } from '../../../../../lib/quote';
import { takeFromReserve } from '../../../../../lib/sales-client';
import type { Account, ReserveKind } from '../../../../../lib/session';
import { useRequestId } from '../../../../../lib/use-request-id';
import { INVALID_AMOUNT } from '../../financeiro/options';
import { AccountPicker } from '../../financeiro/picker';

interface ReserveProps {
  companyId: string;
  kind: ReserveKind;
  /** Tudo o que há reservado para este encargo. */
  amount: string;
  today: string;
}

const AmountField = ({ amount }: Pick<ReserveProps, 'amount'>) => (
  <Field
    label="Valor (R$)"
    name="amount"
    inputMode="decimal"
    autoComplete="off"
    autoFocus
    maxLength={24}
    defaultValue={typedAmount(amount)}
  />
);

/** Paga o encargo: o dinheiro sai da conta e da reserva de uma vez. */
export function UseReserve({
  companyId,
  kind,
  amount,
  today,
  accounts,
}: ReserveProps & { accounts: Account[] }) {
  const withRequestId = useRequestId();
  return (
    <InlineForm
      label="Pagar"
      look="button"
      item={`${RESERVES[kind]} com a reserva`}
      submitLabel="Registrar pagamento"
      submit={async (data) => {
        const typed = parseReais(text(data, 'amount'));
        if (typed === null) return INVALID_AMOUNT;
        return withRequestId((id) =>
          takeFromReserve(companyId, {
            ...{ id, kind, amount: typed, date: text(data, 'date') },
            accountId: text(data, 'accountId'),
          }),
        );
      }}
    >
      <AmountField amount={amount} />
      <AccountPicker
        companyId={companyId}
        label="De onde saiu o dinheiro"
        accounts={accounts}
        today={today}
      />
      <Field
        label="Data do pagamento"
        name="date"
        type="date"
        autoComplete="off"
        defaultValue={today}
        max={today}
      />
      <p>A despesa entra no Financeiro, separada das outras, e o valor sai da reserva.</p>
    </InlineForm>
  );
}

/** Devolve o valor ao dinheiro disponível, sem pagar nada. */
export function ReleaseReserve({ companyId, kind, amount, today }: ReserveProps) {
  const withRequestId = useRequestId();
  return (
    <InlineForm
      label="Liberar"
      item={`a reserva de ${RESERVES[kind]}`}
      submitLabel="Liberar"
      submit={async (data) => {
        const typed = parseReais(text(data, 'amount'));
        if (typed === null) return INVALID_AMOUNT;
        return withRequestId((id) =>
          takeFromReserve(companyId, { id, kind, amount: typed, date: today, accountId: null }),
        );
      }}
    >
      <AmountField amount={amount} />
      <p>
        O valor volta para o dinheiro disponível, e nenhum pagamento é registrado. Use se precisar
        do dinheiro ou se já pagou por fora.
      </p>
    </InlineForm>
  );
}
