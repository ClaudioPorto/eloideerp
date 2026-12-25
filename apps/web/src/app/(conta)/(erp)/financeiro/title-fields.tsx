import Link from 'next/link';
import { Field, SelectField, text } from '../../../../components/form';
import { linkClass } from '../../../../components/ui';
import { createInstallments, createTitle } from '../../../../lib/financial-client';
import type { Contact } from '../../../../lib/session';
import { byId } from './options';

interface ContactFieldProps {
  /** Só os ativos. */
  contacts: Contact[];
  defaultValue?: string | undefined;
}

/** Cliente ou fornecedor, opcional. Enviado como `contactId`, vazio se não informado. */
export function ContactField({ contacts, defaultValue }: ContactFieldProps) {
  return contacts.length > 0 ? (
    <SelectField
      label="Cliente ou fornecedor, se quiser"
      name="contactId"
      required={false}
      defaultValue={defaultValue}
      options={{ '': 'Não informar', ...byId(contacts) }}
    />
  ) : (
    <p>
      Para informar o cliente ou fornecedor,{' '}
      <Link href="/financeiro/clientes" className={linkClass}>
        cadastre o primeiro
      </Link>
      .
    </p>
  );
}

/** Número de parcelas e vencimento, lidos por `saveTitle`. */
export function InstallmentFields() {
  return (
    <>
      <Field
        label="Número de parcelas"
        name="installments"
        type="number"
        inputMode="numeric"
        autoComplete="off"
        min={1}
        max={60}
        defaultValue={1}
        hint="Deixe 1 se não for parcelado."
      />
      <Field
        label="Vencimento"
        name="dueDate"
        type="date"
        autoComplete="off"
        hint="Se for parcelado, é o da primeira. As outras vencem uma por mês, no mesmo dia."
      />
    </>
  );
}

/** Grava o valor a pagar ou a receber, inteiro ou em parcelas. `amount` é o total. */
export function saveTitle(companyId: string, id: string, amount: string, data: FormData) {
  const title = {
    id,
    amount,
    categoryId: text(data, 'categoryId'),
    description: text(data, 'description'),
    competenceDate: text(data, 'competenceDate'),
    dueDate: text(data, 'dueDate'),
    contactId: text(data, 'contactId') || null,
  };
  const installments = Number(text(data, 'installments'));
  return installments > 1
    ? createInstallments(companyId, { ...title, installments })
    : createTitle(companyId, title);
}
