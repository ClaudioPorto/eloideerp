'use client';

import { AddForm } from '../../../../components/add-form';
import { Field, SelectField, text } from '../../../../components/form';
import { createEntry } from '../../../../lib/financial-client';
import { parseReais } from '../../../../lib/money';
import type { Account, Category } from '../../../../lib/session';
import { useRequestId } from '../../../../lib/use-request-id';
import { byId, categoryGroups, INVALID_AMOUNT } from './options';

interface AddEntryProps {
  companyId: string;
  accounts: Account[];
  categories: Category[];
  today: string;
}

export function AddEntry({ companyId, accounts, categories, today }: AddEntryProps) {
  const withRequestId = useRequestId();
  return (
    <AddForm
      label="Adicionar lançamento"
      submit={async (data) => {
        const amount = parseReais(text(data, 'amount'));
        if (amount === null) return INVALID_AMOUNT;
        return withRequestId((id) =>
          createEntry(companyId, {
            id,
            accountId: text(data, 'accountId'),
            categoryId: text(data, 'categoryId'),
            amount,
            description: text(data, 'description'),
            competenceDate: text(data, 'competenceDate'),
            paymentDate: text(data, 'paymentDate'),
          }),
        );
      }}
    >
      <Field label="Descrição" name="description" autoComplete="off" autoFocus maxLength={140} />
      <SelectField label="Categoria" name="categoryId" groups={categoryGroups(categories)} />
      <Field label="Valor (R$)" name="amount" autoComplete="off" maxLength={24} />
      <SelectField label="Conta" name="accountId" options={byId(accounts)} />
      <Field
        label="Data do pagamento"
        name="paymentDate"
        type="date"
        autoComplete="off"
        defaultValue={today}
        max={today}
        hint="Quando o dinheiro entrou ou saiu da conta."
      />
      <Field
        label="Data da venda ou da compra"
        name="competenceDate"
        type="date"
        autoComplete="off"
        defaultValue={today}
        hint="Pode ser diferente da data do pagamento."
      />
    </AddForm>
  );
}
