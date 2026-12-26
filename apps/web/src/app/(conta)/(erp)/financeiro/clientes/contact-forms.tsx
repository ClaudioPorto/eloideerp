'use client';

import { AddForm } from '../../../../../components/add-form';
import { Field, text } from '../../../../../components/form';
import { RegistryActions } from '../../../../../components/registry-actions';
import { formatDocument, formatPhone } from '../../../../../lib/document';
import { changeContact, createContact } from '../../../../../lib/financial-client';
import type { Contact } from '../../../../../lib/session';

export const readContact = (data: FormData) => ({
  name: text(data, 'name'),
  document: text(data, 'document'),
  email: text(data, 'email'),
  phone: text(data, 'phone'),
});

export function AddContact({ companyId }: { companyId: string }) {
  return (
    <AddForm
      label="Adicionar cliente ou fornecedor"
      submit={(data) => createContact(companyId, readContact(data))}
    >
      <ContactFields />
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
      submit={(data) => changeContact(companyId, contact.id, readContact(data))}
      archive={(archived) => changeContact(companyId, contact.id, { archived })}
    >
      <ContactFields contact={contact} />
    </RegistryActions>
  );
}

/** `autoComplete="off"`: os dados são de outra pessoa, não de quem preenche. */
export function ContactFields({ contact }: { contact?: Contact }) {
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
    </>
  );
}
