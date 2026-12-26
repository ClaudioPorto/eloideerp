'use client';

import { useState } from 'react';
import { AddForm } from '../../../../../components/add-form';
import { Checkbox } from '../../../../../components/checkbox';
import { Field, text } from '../../../../../components/form';
import { RegistryActions } from '../../../../../components/registry-actions';
import type { ActionResult } from '../../../../../lib/api-client';
import { formatDocument, formatPhone } from '../../../../../lib/document';
import {
  changeContact,
  type ContactData,
  createContact,
} from '../../../../../lib/financial-client';
import { parseReais } from '../../../../../lib/money';
import { typedAmount } from '../../../../../lib/quote';
import type { Contact } from '../../../../../lib/session';

export type ContactRole = 'customer' | 'supplier';

const INVALID_TERMS: ActionResult = {
  ok: false,
  message: 'Informe o pedido mínimo e o frete em reais, como 150,00, ou deixe em branco.',
};

/** Lê o formulário e envia; sem valores que dê para entender, nem envia. */
export async function sendContact(
  data: FormData,
  send: (contact: ContactData) => Promise<ActionResult>,
): Promise<ActionResult> {
  const terms: { minOrder?: string | null; freight?: string | null } = {};
  for (const name of ['minOrder', 'freight'] as const) {
    if (!data.has(name)) continue;
    const typed = text(data, name).trim();
    const amount = typed ? parseReais(typed) : null;
    if (typed && amount === null) return INVALID_TERMS;
    terms[name] = amount;
  }
  // Só a tela de cadastro pergunta. Sem marcar nada, a API explica.
  const roles = data.has('asksRoles') && {
    isCustomer: data.has('isCustomer'),
    isSupplier: data.has('isSupplier'),
  };
  return send({ ...readContact(data), ...terms, ...roles });
}

const readContact = (data: FormData) => ({
  name: text(data, 'name'),
  document: text(data, 'document'),
  email: text(data, 'email'),
  phone: text(data, 'phone'),
});

export function AddContact({ companyId, role }: { companyId: string; role: ContactRole }) {
  return (
    <AddForm
      label={role === 'customer' ? 'Novo cliente' : 'Novo fornecedor'}
      submit={(data) => sendContact(data, (contact) => createContact(companyId, contact))}
    >
      <RoleFields isCustomer={role === 'customer'} isSupplier={role === 'supplier'} />
    </AddForm>
  );
}

export function ContactActions({ companyId, contact }: { companyId: string; contact: Contact }) {
  return (
    <RegistryActions
      name={contact.name}
      archived={contact.archived}
      editLabel="Editar"
      submitLabel="Salvar"
      submit={(data) => sendContact(data, (change) => changeContact(companyId, contact.id, change))}
      archive={(archived) => changeContact(companyId, contact.id, { archived })}
    >
      <RoleFields {...contact} contact={contact} />
    </RegistryActions>
  );
}

interface RoleFieldsProps extends Pick<Contact, 'isCustomer' | 'isSupplier'> {
  contact?: Contact;
}

/** O cadastro inteiro, com as listas em que ele aparece. */
function RoleFields({ contact, ...initial }: RoleFieldsProps) {
  const [isCustomer, setCustomer] = useState(initial.isCustomer);
  const [isSupplier, setSupplier] = useState(initial.isSupplier);
  return (
    <>
      <fieldset>
        <legend className="font-medium">Esta pessoa ou empresa é</legend>
        <input type="hidden" name="asksRoles" value="on" />
        <div className="flex flex-wrap gap-x-6">
          <Checkbox name="isCustomer" checked={isCustomer} onChange={setCustomer}>
            Cliente
          </Checkbox>
          <Checkbox name="isSupplier" checked={isSupplier} onChange={setSupplier}>
            Fornecedor
          </Checkbox>
        </div>
      </fieldset>
      <ContactFields {...(contact && { contact })} supplier={isSupplier} />
    </>
  );
}

/** `autoComplete="off"`: os dados são de outra pessoa, não de quem preenche. */
interface ContactFieldsProps {
  contact?: Contact;
  /** Pergunta também o que só um fornecedor tem. */
  supplier?: boolean;
}

export function ContactFields({ contact, supplier = false }: ContactFieldsProps) {
  return (
    <>
      <Field
        label="Nome"
        name="name"
        autoComplete="off"
        autoFocus
        maxLength={120}
        defaultValue={contact?.name}
      />
      <Field
        label="CPF ou CNPJ, se tiver"
        name="document"
        autoComplete="off"
        required={false}
        maxLength={24}
        defaultValue={contact?.document ? formatDocument(contact.document) : ''}
      />
      <Field
        label="Telefone com DDD, se tiver"
        name="phone"
        type="tel"
        autoComplete="off"
        required={false}
        maxLength={24}
        defaultValue={contact?.phone ? formatPhone(contact.phone) : ''}
      />
      <Field
        label="E-mail, se tiver"
        name="email"
        type="email"
        autoComplete="off"
        required={false}
        maxLength={254}
        defaultValue={contact?.email ?? ''}
      />
      {supplier && (
        <>
          <Field
            label="Se é fornecedor: pedido mínimo em reais"
            name="minOrder"
            inputMode="decimal"
            autoComplete="off"
            required={false}
            maxLength={24}
            defaultValue={contact?.minOrder ? typedAmount(contact.minOrder) : ''}
            hint="O menor valor de compra que ele aceita. Deixe em branco se não tem."
          />
          <Field
            label="Se é fornecedor: frete em reais"
            name="freight"
            inputMode="decimal"
            autoComplete="off"
            required={false}
            maxLength={24}
            defaultValue={contact?.freight ? typedAmount(contact.freight) : ''}
            hint="Quanto ele cobra para entregar cada compra."
          />
        </>
      )}
    </>
  );
}
