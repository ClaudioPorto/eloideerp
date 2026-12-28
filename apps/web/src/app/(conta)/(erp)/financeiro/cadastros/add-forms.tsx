'use client';

import { AddForm } from '../../../../../components/add-form';
import { Field, SelectField, text } from '../../../../../components/form';
import type { ActionResult } from '../../../../../lib/api-client';
import { createAccount, createCard } from '../../../../../lib/financial-client';
import { parseReais } from '../../../../../lib/money';
import type { AccountKind } from '../../../../../lib/session';
import { CardFields, readCard } from './card-fields';
import { ACCOUNT_KINDS } from './labels';

export function AddAccount({ companyId }: { companyId: string }) {
  return (
    <AddForm
      label="Adicionar caixa ou banco"
      submit={async (data) => {
        const account = readAccount(data);
        return account ? createAccount(companyId, account) : INVALID_BALANCE;
      }}
    >
      <AccountFields />
    </AddForm>
  );
}

export const INVALID_BALANCE: ActionResult = {
  ok: false,
  message: 'Informe o saldo em reais, como 1.234,56.',
};

/** `false` se o saldo não for um valor em reais. */
export function readAccount(data: FormData) {
  const openingBalance = parseReais(text(data, 'openingBalance'));
  return (
    openingBalance !== null && {
      name: text(data, 'name'),
      kind: text(data, 'kind') as AccountKind,
      openingBalance,
      openingDate: text(data, 'openingDate'),
    }
  );
}

interface AccountFieldsProps {
  /** O caixa não tem o que escolher; o banco, só entre os tipos dele. */
  place?: 'cash' | 'bank' | undefined;
  today?: string;
}

export function AccountFields({ place, today }: AccountFieldsProps) {
  const { CASH, ...banks } = ACCOUNT_KINDS;
  return (
    <>
      <NameField
        hint={
          place === 'cash'
            ? 'Por exemplo, Caixa da loja.'
            : place === 'bank'
              ? 'O nome do banco.'
              : 'Por exemplo, Caixa ou o nome do banco.'
        }
      />
      {place === 'cash' ? (
        <input type="hidden" name="kind" value="CASH" />
      ) : (
        <SelectField
          label="Tipo"
          name="kind"
          options={place === 'bank' ? banks : { CASH, ...banks }}
        />
      )}
      <Field
        label="Saldo inicial (R$)"
        name="openingBalance"
        autoComplete="off"
        maxLength={24}
        hint="Quanto havia no começo do dia informado abaixo. Não pode ser alterado depois."
      />
      <Field
        label="Data do saldo inicial"
        name="openingDate"
        type="date"
        autoComplete="off"
        defaultValue={today}
        max={today}
        hint="A conta só aceita entradas e saídas a partir deste dia."
      />
    </>
  );
}

export function AddCard({ companyId }: { companyId: string }) {
  return (
    <AddForm label="Adicionar cartão" submit={(data) => createCard(companyId, readCard(data))}>
      <CardFields />
    </AddForm>
  );
}

interface NameFieldProps {
  hint?: string;
  defaultValue?: string;
}

export function NameField(props: NameFieldProps) {
  return <Field label="Nome" name="name" autoComplete="off" autoFocus maxLength={60} {...props} />;
}
