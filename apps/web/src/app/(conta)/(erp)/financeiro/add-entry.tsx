'use client';

import { useState } from 'react';
import { AddForm } from '../../../../components/add-form';
import { Field, SelectField, text } from '../../../../components/form';
import { createEntry } from '../../../../lib/financial-client';
import { parseReais } from '../../../../lib/money';
import type { Account, Category, CategoryKind } from '../../../../lib/session';

interface AddEntryProps {
  companyId: string;
  accounts: Account[];
  categories: Category[];
  today: string;
}

const byId = (items: { id: string; name: string }[]) =>
  Object.fromEntries(items.map(({ id, name }) => [id, name]));

export function AddEntry({ companyId, accounts, categories, today }: AddEntryProps) {
  // Muda só depois de salvar: tentar de novo após uma falha de conexão não duplica o lançamento.
  const [id, setId] = useState<string>();
  const ofKind = (kind: CategoryKind) => byId(categories.filter((item) => item.kind === kind));

  return (
    <AddForm
      label="Adicionar lançamento"
      submit={async (data) => {
        const amount = parseReais(text(data, 'amount'));
        if (amount === null) {
          return { ok: false, message: 'Informe o valor em reais, como 1.234,56.' };
        }
        const entryId = id ?? crypto.randomUUID();
        setId(entryId);
        const result = await createEntry(companyId, {
          id: entryId,
          accountId: text(data, 'accountId'),
          categoryId: text(data, 'categoryId'),
          amount,
          description: text(data, 'description'),
          competenceDate: text(data, 'competenceDate'),
          paymentDate: text(data, 'paymentDate'),
        });
        if (result.ok) setId(undefined);
        return result;
      }}
    >
      <Field label="Descrição" name="description" autoComplete="off" autoFocus maxLength={140} />
      <SelectField
        label="Categoria"
        name="categoryId"
        groups={Object.fromEntries(
          Object.entries({ Receitas: ofKind('INCOME'), Despesas: ofKind('EXPENSE') }).filter(
            ([, items]) => Object.keys(items).length > 0,
          ),
        )}
      />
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
