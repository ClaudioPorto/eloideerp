'use client';

import { FolderPlus } from 'lucide-react';
import { useState } from 'react';
import { AddForm } from '../../../../../components/add-form';
import { FormDialog } from '../../../../../components/form-dialog';
import { SelectField, text } from '../../../../../components/form';
import { RegistryActions } from '../../../../../components/registry-actions';
import { RowButton } from '../../../../../components/row-button';
import { possibleParents } from '../../../../../lib/categories';
import { changeCategory, createCategory } from '../../../../../lib/financial-client';
import type { Category, CategoryKind } from '../../../../../lib/session';
import { NameField } from './add-forms';
import { CATEGORY_KINDS } from './labels';

interface CategoriesProps {
  companyId: string;
  /** Todas, com as arquivadas. */
  categories: Category[];
}

export function AddCategory({ companyId, categories }: CategoriesProps) {
  return (
    <AddForm
      label="Adicionar categoria"
      submit={(data) =>
        createCategory(companyId, {
          ...readCategory(data),
          kind: text(data, 'kind') as CategoryKind,
        })
      }
    >
      <NewCategoryFields categories={categories} />
    </AddForm>
  );
}

function NewCategoryFields({ categories }: Pick<CategoriesProps, 'categories'>) {
  const [kind, setKind] = useState<CategoryKind>('INCOME');
  return (
    <>
      <NameField hint="Por exemplo, Vendas ou Aluguel." />
      <SelectField
        label="Tipo"
        name="kind"
        options={CATEGORY_KINDS}
        value={kind}
        onChange={(event) => setKind(event.target.value as CategoryKind)}
      />
      <ParentField key={kind} categories={categories} kind={kind} />
    </>
  );
}

export function CategoryActions({
  companyId,
  categories,
  category,
}: CategoriesProps & { category: Category }) {
  const { id, name, kind, archived, parentId } = category;
  const [adding, setAdding] = useState(false);
  return (
    <>
      {!archived && (
        <RowButton
          icon={FolderPlus}
          label="Criar subcategoria em"
          item={name}
          onClick={() => setAdding(true)}
        />
      )}
      <RegistryActions
        name={name}
        archived={archived}
        editLabel="Editar"
        submitLabel="Salvar"
        submit={(data) => changeCategory(companyId, id, readCategory(data))}
        archive={(value) => changeCategory(companyId, id, { archived: value })}
      >
        <NameField defaultValue={name} />
        <ParentField categories={categories} kind={kind} categoryId={id} initial={parentId} />
      </RegistryActions>
      {adding && (
        <FormDialog
          title={`Nova subcategoria de ${name}`}
          submitLabel="Salvar"
          submit={(data) =>
            createCategory(companyId, { name: text(data, 'name'), kind, parentId: id })
          }
          onClose={() => setAdding(false)}
        >
          <NameField hint={`Os valores dela também somam em ${name}.`} />
        </FormDialog>
      )}
    </>
  );
}

interface ParentFieldProps {
  categories: Category[];
  kind: CategoryKind;
  /** A categoria que está sendo mudada, que não pode ficar dentro dela mesma. */
  categoryId?: string;
  initial?: string | null;
}

/** Não aparece enquanto não há onde pôr a categoria. */
export function ParentField({ categories, kind, categoryId, initial }: ParentFieldProps) {
  const parents = possibleParents(categories, kind, categoryId);
  // A categoria pai arquivada continua escolhida até a pessoa trocar.
  const current = categories.find(({ id }) => id === initial);
  if (current?.archived) parents.unshift({ ...current, path: current.name, lineage: [] });
  if (parents.length === 0) return null;
  return (
    <SelectField
      label="Categoria pai"
      name="parentId"
      required={false}
      options={{
        '': 'Nenhuma: é uma categoria principal',
        ...Object.fromEntries(parents.map(({ id, path }) => [id, path])),
      }}
      defaultValue={initial ?? ''}
      hint="Os valores desta categoria também somam na categoria pai."
    />
  );
}

export const readCategory = (data: FormData) => ({
  name: text(data, 'name'),
  parentId: text(data, 'parentId') || null,
});
