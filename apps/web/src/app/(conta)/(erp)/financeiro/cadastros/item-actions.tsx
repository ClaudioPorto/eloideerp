'use client';

import { Field, text } from '../../../../../components/form';
import { RegistryActions } from '../../../../../components/registry-actions';
import { changeItem, type Resource } from '../../../../../lib/financial-client';

interface ItemActionsProps {
  companyId: string;
  resource: Resource;
  id: string;
  name: string;
  archived: boolean;
}

export function ItemActions({ companyId, resource, id, name, archived }: ItemActionsProps) {
  return (
    <RegistryActions
      name={name}
      archived={archived}
      editLabel="Renomear"
      submitLabel="Salvar nome"
      submit={(data) => changeItem(companyId, resource, id, { name: text(data, 'name') })}
      archive={(value) => changeItem(companyId, resource, id, { archived: value })}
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
