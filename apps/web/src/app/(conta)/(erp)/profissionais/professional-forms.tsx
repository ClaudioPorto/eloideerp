'use client';

import { AddForm } from '../../../../components/add-form';
import { Field, text } from '../../../../components/form';
import { RegistryActions } from '../../../../components/registry-actions';
import {
  changeProfessional,
  createProfessional,
  type ProfessionalData,
} from '../../../../lib/sales-client';
import type { Professional } from '../../../../lib/session';
import { useRequestId } from '../../../../lib/use-request-id';
import { NameField } from '../financeiro/cadastros/add-forms';
import { Picker, withCurrent } from '../financeiro/picker';

const readProfessional = (data: FormData): ProfessionalData => ({
  name: text(data, 'name'),
  specialty: text(data, 'specialty'),
});

export function AddProfessional({ companyId }: { companyId: string }) {
  const withRequestId = useRequestId();
  return (
    <AddForm
      label="Novo profissional"
      submit={(data) =>
        withRequestId((id) => createProfessional(companyId, { id, ...readProfessional(data) }))
      }
    >
      <ProfessionalFields />
    </AddForm>
  );
}

export function ProfessionalActions({
  companyId,
  professional,
}: {
  companyId: string;
  professional: Professional;
}) {
  const { id, name, specialty, archived } = professional;
  return (
    <RegistryActions
      name={name}
      archived={archived}
      editLabel="Editar"
      submitLabel="Salvar"
      submit={(data) => changeProfessional(companyId, id, readProfessional(data))}
      archive={(value) => changeProfessional(companyId, id, { archived: value })}
    >
      <ProfessionalFields name={name} specialty={specialty} />
    </RegistryActions>
  );
}

function ProfessionalFields({
  name = '',
  specialty,
}: {
  name?: string;
  specialty?: string | null;
}) {
  return (
    <>
      <NameField defaultValue={name} />
      <Field
        label="O que faz, se quiser"
        name="specialty"
        autoComplete="off"
        required={false}
        maxLength={60}
        defaultValue={specialty ?? ''}
        hint="Por exemplo, Cabeleireira ou Manicure."
      />
    </>
  );
}

interface ProfessionalPickerProps {
  companyId: string;
  /** Só os ativos. */
  professionals: Professional[];
  /** O do registro, mesmo arquivado depois. */
  current: { id: string; name: string } | null;
  initial?: string | undefined;
  /** Nome escrito antes de haver o cadastro. */
  written: string | null;
}

export function ProfessionalPicker({
  companyId,
  professionals,
  current,
  initial = current?.id,
  written,
}: ProfessionalPickerProps) {
  return (
    <Picker
      label="Quem vai atender, se quiser"
      name="professionalId"
      items={withCurrent(professionals, current)}
      initial={initial}
      optional
      addLabel="Novo profissional"
      hint={
        written
          ? `Está escrito “${written}”. Escolha ou cadastre a pessoa para o horário entrar na agenda dela.`
          : undefined
      }
      fields={<ProfessionalFields name={written ?? ''} />}
      create={(id, data) => createProfessional(companyId, { id, ...readProfessional(data) })}
    />
  );
}
