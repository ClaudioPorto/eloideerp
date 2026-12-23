'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { Field, Form, SelectField, text } from '../../../../components/form';
import { secondaryButtonClass } from '../../../../components/ui';
import type { ActionResult } from '../../../../lib/api-client';
import { createAccount, createCategory } from '../../../../lib/financial-client';
import { parseReais } from '../../../../lib/money';
import type { AccountKind, CategoryKind } from '../../../../lib/session';
import { ACCOUNT_KINDS, CATEGORY_KINDS } from './labels';

export function AddAccount({ companyId }: { companyId: string }) {
  return (
    <AddForm
      label="Adicionar conta"
      submit={async (data) => {
        const openingBalance = parseReais(text(data, 'openingBalance'));
        if (openingBalance === null) {
          return { ok: false, message: 'Informe o saldo em reais, como 1.234,56.' };
        }
        return createAccount(companyId, {
          name: text(data, 'name'),
          kind: text(data, 'kind') as AccountKind,
          openingBalance,
          openingDate: text(data, 'openingDate'),
        });
      }}
    >
      <NameField hint="Por exemplo, Caixa ou o nome do banco." />
      <SelectField label="Tipo" name="kind" options={ACCOUNT_KINDS} />
      <Field
        label="Saldo inicial (R$)"
        name="openingBalance"
        autoComplete="off"
        maxLength={24}
        hint="Quanto havia no começo do dia informado abaixo. Não pode ser alterado depois."
      />
      <Field label="Data do saldo inicial" name="openingDate" type="date" autoComplete="off" />
    </AddForm>
  );
}

export function AddCategory({ companyId }: { companyId: string }) {
  return (
    <AddForm
      label="Adicionar categoria"
      submit={(data) =>
        createCategory(companyId, {
          name: text(data, 'name'),
          kind: text(data, 'kind') as CategoryKind,
        })
      }
    >
      <NameField hint="Por exemplo, Vendas ou Aluguel." />
      <SelectField label="Tipo" name="kind" options={CATEGORY_KINDS} />
    </AddForm>
  );
}

function NameField({ hint }: { hint: string }) {
  return <Field label="Nome" name="name" autoComplete="off" autoFocus maxLength={60} hint={hint} />;
}

interface AddFormProps {
  label: string;
  submit: (data: FormData) => Promise<ActionResult>;
  children: ReactNode;
}

/** Botão que abre o formulário. Ao salvar, o formulário fecha e a lista é atualizada. */
function AddForm({ label, submit, children }: AddFormProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex w-full max-w-md flex-col items-start gap-4">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={secondaryButtonClass}
      >
        {label}
      </button>
      {open && (
        <div className="w-full">
          <Form
            submitLabel="Salvar"
            submit={submit}
            onSuccess={() => {
              setOpen(false);
              router.refresh();
            }}
          >
            {children}
          </Form>
        </div>
      )}
    </div>
  );
}
