'use client';

import { Field, text } from '../../../../../components/form';
import { RegistryActions } from '../../../../../components/registry-actions';
import { changeAccount } from '../../../../../lib/financial-client';

interface AccountActionsProps {
  companyId: string;
  id: string;
  name: string;
  archived: boolean;
}

export function AccountActions({ companyId, id, name, archived }: AccountActionsProps) {
  return (
    <RegistryActions
      name={name}
      archived={archived}
      editLabel="Renomear"
      submitLabel="Salvar nome"
      submit={(data) => changeAccount(companyId, id, { name: text(data, 'name') })}
      archive={(value) => changeAccount(companyId, id, { archived: value })}
    >
      <Field
        label="Novo nome"
        name="name"
        autoComplete="off"
        autoFocus
        maxLength={60}
        defaultValue={name}
      />
    </RegistryActions>
  );
}
