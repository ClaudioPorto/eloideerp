'use client';

import { AddForm } from '../../../../../components/add-form';
import { Field, SelectField, text } from '../../../../../components/form';
import { createAccount, createCard, createCategory } from '../../../../../lib/financial-client';
import { parseReais } from '../../../../../lib/money';
import type { AccountKind, CategoryKind } from '../../../../../lib/session';
import { CardFields, readCard } from './card-fields';
import { ACCOUNT_KINDS, CATEGORY_KINDS } from './labels';

export function AddAccount({ companyId }: { companyId: string }) {
  return (
    <AddForm
      label="Adicionar caixa ou banco"
      submit={async (data) => {
        const openingBalance = parseReais(text(data, 'openingBalance'));
        if (openingBalance === null) {
          return { ok: false, message: 'Informe o saldo em reais, como 1.234,56.' };
        }
        return createAccount(companyId, {
          name: text(data, 'name'),
          kind: text(data, 'kind') as AccountKind,
          openingBalance,
          openingDate: text(data, 'openingDate'),
        });
      }}
    >
      <NameField hint="Por exemplo, Caixa ou o nome do banco." />
      <SelectField label="Tipo" name="kind" options={ACCOUNT_KINDS} />
      <Field
        label="Saldo inicial (R$)"
        name="openingBalance"
        autoComplete="off"
        maxLength={24}
        hint="Quanto havia no começo do dia informado abaixo. Não pode ser alterado depois."
      />
      <Field label="Data do saldo inicial" name="openingDate" type="date" autoComplete="off" />
    </AddForm>
  );
}

export function AddCard({ companyId }: { companyId: string }) {
  return (
    <AddForm label="Adicionar cartão" submit={(data) => createCard(companyId, readCard(data))}>
      <CardFields />
    </AddForm>
  );
}

export function AddCategory({ companyId }: { companyId: string }) {
  return (
    <AddForm
      label="Adicionar categoria"
      submit={(data) =>
        createCategory(companyId, {
          name: text(data, 'name'),
          kind: text(data, 'kind') as CategoryKind,
        })
      }
    >
      <NameField hint="Por exemplo, Vendas ou Aluguel." />
      <SelectField label="Tipo" name="kind" options={CATEGORY_KINDS} />
    </AddForm>
  );
}

function NameField({ hint }: { hint: string }) {
  return <Field label="Nome" name="name" autoComplete="off" autoFocus maxLength={60} hint={hint} />;
}
