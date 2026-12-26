'use client';

import { AddForm } from '../../../../../components/add-form';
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
  return send({ ...readContact(data), ...terms });
}

const readContact = (data: FormData) => ({
  name: text(data, 'name'),
  document: text(data, 'document'),
  email: text(data, 'email'),
  phone: text(data, 'phone'),
});

export function AddContact({ companyId }: { companyId: string }) {
  return (
    <AddForm
      label="Adicionar cliente ou fornecedor"
      submit={(data) => sendContact(data, (contact) => createContact(companyId, contact))}
    >
      <ContactFields supplier />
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
      <ContactFields contact={contact} supplier />
    </RegistryActions>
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
