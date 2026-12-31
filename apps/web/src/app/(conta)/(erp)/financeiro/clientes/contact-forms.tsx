'use client';

import { useState } from 'react';
import { AddForm } from '../../../../../components/add-form';
import { Checkbox } from '../../../../../components/checkbox';
import { Field, SelectField, text } from '../../../../../components/form';
import { RegistryActions } from '../../../../../components/registry-actions';
import type { ActionResult } from '../../../../../lib/api-client';
import { BONDS, parseRate } from '../../../../../lib/collaborators';
import { formatDocument, formatPhone } from '../../../../../lib/document';
import {
  changeContact,
  type ContactData,
  createContact,
} from '../../../../../lib/financial-client';
import { parseReais } from '../../../../../lib/money';
import { typedAmount } from '../../../../../lib/quote';
import type { CollaboratorBond, Contact } from '../../../../../lib/session';

export type ContactRole = 'customer' | 'supplier' | 'collaborator';

const ADD_LABELS: Record<ContactRole, string> = {
  customer: 'Novo cliente',
  supplier: 'Novo fornecedor',
  collaborator: 'Novo colaborador',
};

const INVALID_TERMS: ActionResult = {
  ok: false,
  message: 'Informe o pedido mínimo e o frete em reais, como 150,00, ou deixe em branco.',
};

const INVALID_RATE: ActionResult = {
  ok: false,
  message: 'Informe a comissão em porcentagem, como 40 ou 12,5.',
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
    isCollaborator: data.has('isCollaborator'),
  };
  const typedRate = text(data, 'commissionRate').trim();
  const commissionRate = typedRate ? parseRate(typedRate) : null;
  if (typedRate && commissionRate === null) return INVALID_RATE;
  const work = data.has('specialty') && {
    specialty: text(data, 'specialty'),
    bond: (text(data, 'bond') || null) as CollaboratorBond | null,
    commissionRate,
    rentedSpace: text(data, 'rentedSpace') || null,
  };
  return send({ ...readContact(data), ...terms, ...work, ...roles });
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
      label={ADD_LABELS[role]}
      submit={(data) => sendContact(data, (contact) => createContact(companyId, contact))}
    >
      <RoleFields
        isCustomer={role === 'customer'}
        isSupplier={role === 'supplier'}
        isCollaborator={role === 'collaborator'}
      />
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
      archive={
        contact.bond === 'OWNER'
          ? undefined
          : (archived) => changeContact(companyId, contact.id, { archived })
      }
    >
      <RoleFields {...contact} contact={contact} />
    </RegistryActions>
  );
}

interface RoleFieldsProps extends Pick<Contact, 'isCustomer' | 'isSupplier' | 'isCollaborator'> {
  contact?: Contact;
}

/** O cadastro inteiro, com as listas em que ele aparece. */
function RoleFields({ contact, ...initial }: RoleFieldsProps) {
  const [isCustomer, setCustomer] = useState(initial.isCustomer);
  const [isSupplier, setSupplier] = useState(initial.isSupplier);
  const [isCollaborator, setCollaborator] = useState(initial.isCollaborator);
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
          {contact?.bond === 'OWNER' ? (
            <input type="hidden" name="isCollaborator" value="on" />
          ) : (
            <Checkbox name="isCollaborator" checked={isCollaborator} onChange={setCollaborator}>
              Colaborador
            </Checkbox>
          )}
        </div>
      </fieldset>
      <ContactFields
        {...(contact && { contact })}
        supplier={isSupplier}
        collaborator={isCollaborator}
      />
    </>
  );
}

/** `autoComplete="off"`: os dados são de outra pessoa, não de quem preenche. */
interface ContactFieldsProps {
  contact?: Contact;
  /** Pergunta também o que só um fornecedor tem. */
  supplier?: boolean;
  /** Pergunta também o que a pessoa faz. */
  collaborator?: boolean;
  /** Nome que já vem escrito, se o cadastro é novo. */
  name?: string;
}

export function ContactFields({
  contact,
  supplier = false,
  collaborator = false,
  name = contact?.name ?? '',
}: ContactFieldsProps) {
  return (
    <>
      <Field
        label="Nome"
        name="name"
        autoComplete="off"
        autoFocus
        maxLength={120}
        defaultValue={name}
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
      {collaborator && (
        <>
          <Field
            label="Se é colaborador: o que faz"
            name="specialty"
            autoComplete="off"
            required={false}
            maxLength={60}
            defaultValue={contact?.specialty ?? ''}
            hint="Por exemplo, Motorista ou Cabeleireira."
          />
          <BondFields contact={contact} />
        </>
      )}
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

/** Como a pessoa trabalha com a empresa. O vínculo diz o que mais perguntar. */
function BondFields({ contact }: { contact: Contact | undefined }) {
  const [bond, setBond] = useState<string>(contact?.bond ?? '');
  if (contact?.bond === 'OWNER') return <input type="hidden" name="bond" value="OWNER" />;
  return (
    <>
      <SelectField
        label="Como trabalha com você"
        name="bond"
        required={false}
        options={{ '': 'Não informar', ...BONDS }}
        value={bond}
        onChange={(event) => setBond(event.target.value)}
      />
      {(bond === 'COMMISSION' || bond === 'EMPLOYEE') && (
        <Field
          label={bond === 'COMMISSION' ? 'Comissão (%)' : 'Comissão (%), se também recebe'}
          name="commissionRate"
          inputMode="decimal"
          autoComplete="off"
          required={bond === 'COMMISSION'}
          maxLength={8}
          defaultValue={contact?.commissionRate?.replace('.', ',') ?? ''}
          hint="Quanto a pessoa ganha do valor de cada serviço. Vale para os próximos que forem marcados como atendidos."
        />
      )}
      {bond === 'SPACE_RENTAL' && (
        <Field
          label="O que aluga"
          name="rentedSpace"
          autoComplete="off"
          required={false}
          maxLength={60}
          defaultValue={contact?.rentedSpace ?? ''}
          hint="Por exemplo, Cadeira de corte, Cadeira para unhas ou Sala."
        />
      )}
      {(bond === 'EMPLOYEE' || bond === 'SPACE_RENTAL') && (
        <p className="text-sm">
          Depois de salvar, toque no nome da pessoa para registrar o valor de todo mês.
        </p>
      )}
    </>
  );
}
