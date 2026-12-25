'use client';

import { AddForm } from '../../../../../components/add-form';
import { Field, SelectField, text } from '../../../../../components/form';
import { createTransfer } from '../../../../../lib/financial-client';
import { parseReais } from '../../../../../lib/money';
import type { Account } from '../../../../../lib/session';
import { useRequestId } from '../../../../../lib/use-request-id';
import { byId, INVALID_AMOUNT } from '../options';

interface AddTransferProps {
  companyId: string;
  /** Pelo menos duas. */
  accounts: Account[];
  today: string;
}

export function AddTransfer({ companyId, accounts, today }: AddTransferProps) {
  const withRequestId = useRequestId();
  return (
    <AddForm
      label="Transferir entre contas"
      submit={async (data) => {
        const amount = parseReais(text(data, 'amount'));
        if (amount === null) return INVALID_AMOUNT;
        return withRequestId((id) =>
          createTransfer(companyId, {
            id,
            fromAccountId: text(data, 'fromAccountId'),
            toAccountId: text(data, 'toAccountId'),
            amount,
            transferDate: text(data, 'transferDate'),
          }),
        );
      }}
    >
      <SelectField label="De" name="fromAccountId" options={byId(accounts)} autoFocus />
      <SelectField
        label="Para"
        name="toAccountId"
        options={byId(accounts)}
        defaultValue={accounts[1]?.id}
      />
      <Field label="Valor (R$)" name="amount" autoComplete="off" maxLength={24} />
      <Field
        label="Data da transferência"
        name="transferDate"
        type="date"
        autoComplete="off"
        defaultValue={today}
        max={today}
      />
    </AddForm>
  );
}
