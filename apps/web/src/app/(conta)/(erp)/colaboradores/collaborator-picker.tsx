'use client';

import { createContact } from '../../../../lib/financial-client';
import type { Contact } from '../../../../lib/session';
import { ContactFields, sendContact } from '../financeiro/clientes/contact-forms';
import { Picker, withCurrent } from '../financeiro/picker';

interface CollaboratorPickerProps {
  companyId: string;
  /** Só os ativos. */
  collaborators: Contact[];
  /** O do registro, mesmo arquivado depois. */
  current: { id: string; name: string } | null;
  initial?: string | undefined;
  /** Nome escrito antes de haver o cadastro. */
  written: string | null;
}

export function CollaboratorPicker({
  companyId,
  collaborators,
  current,
  initial = current?.id,
  written,
}: CollaboratorPickerProps) {
  return (
    <Picker
      label="Quem vai atender, se quiser"
      name="collaboratorId"
      items={withCurrent(collaborators, current)}
      initial={initial}
      optional
      addLabel="Novo colaborador"
      hint={
        written
          ? `Está escrito “${written}”. Escolha ou cadastre a pessoa para o horário entrar na agenda dela.`
          : undefined
      }
      fields={<ContactFields collaborator name={written ?? ''} />}
      create={(id, data) =>
        sendContact(data, (contact) =>
          createContact(companyId, {
            id,
            ...contact,
            ...{ isCustomer: false, isSupplier: false, isCollaborator: true },
          }),
        )
      }
    />
  );
}
