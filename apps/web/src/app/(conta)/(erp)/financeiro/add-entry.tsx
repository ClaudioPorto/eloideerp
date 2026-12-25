'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AddForm } from '../../../../components/add-form';
import { Field, SelectField, text } from '../../../../components/form';
import { createEntry } from '../../../../lib/financial-client';
import { parseReais } from '../../../../lib/money';
import type { Account, Category, Contact } from '../../../../lib/session';
import { useRequestId } from '../../../../lib/use-request-id';
import { byId, categoryGroups, INVALID_AMOUNT } from './options';
import { ContactField, InstallmentFields, saveTitle } from './title-fields';

/** Só o que já foi pago é lançamento. O resto fica em aberto, em "A pagar e a receber". */
const PAYMENT = { now: 'Já foi pago ou recebido', later: 'A prazo ou parcelado' };

interface AddEntryProps {
  companyId: string;
  accounts: Account[];
  categories: Category[];
  /** Só os ativos. */
  contacts: Contact[];
  today: string;
}

export function AddEntry({ companyId, accounts, categories, contacts, today }: AddEntryProps) {
  const router = useRouter();
  const withRequestId = useRequestId();
  const [payment, setPayment] = useState('now');
  const later = payment === 'later';
  return (
    <AddForm
      label="Adicionar lançamento"
      submit={async (data) => {
        const amount = parseReais(text(data, 'amount'));
        if (amount === null) return INVALID_AMOUNT;
        if (later) {
          const result = await withRequestId((id) => saveTitle(companyId, id, amount, data));
          // Mostra onde as parcelas ficaram.
          if (result.ok) router.push('/financeiro/titulos');
          return result;
        }
        return withRequestId((id) =>
          createEntry(companyId, {
            id,
            accountId: text(data, 'accountId'),
            categoryId: text(data, 'categoryId'),
            amount,
            description: text(data, 'description'),
            competenceDate: text(data, 'competenceDate'),
            paymentDate: text(data, 'paymentDate'),
            contactId: text(data, 'contactId') || null,
          }),
        );
      }}
    >
      <Field label="Descrição" name="description" autoComplete="off" autoFocus maxLength={140} />
      <SelectField label="Categoria" name="categoryId" groups={categoryGroups(categories)} />
      <ContactField contacts={contacts} />
      <Field
        label={later ? 'Valor total (R$)' : 'Valor (R$)'}
        name="amount"
        autoComplete="off"
        maxLength={24}
      />
      <SelectField
        label="Pagamento"
        name="payment"
        options={PAYMENT}
        value={payment}
        onChange={(event) => setPayment(event.target.value)}
      />
      {later ? (
        <>
          <InstallmentFields />
          <p>
            Fica em “A pagar e a receber”. Cada parcela entra nos lançamentos quando você registrar
            o pagamento.
          </p>
        </>
      ) : (
        <>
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
        </>
      )}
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
