'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { Dialog } from '../../../../components/dialog';
import { Form, SelectField, text } from '../../../../components/form';
import { linkClass } from '../../../../components/ui';
import type { ActionResult } from '../../../../lib/api-client';
import {
  createAccount,
  createCard,
  createCategory,
  createContact,
} from '../../../../lib/financial-client';
import { placeCategories } from '../../../../lib/categories';
import type { Account, Card, Category, CategoryKind, Contact } from '../../../../lib/session';
import { useRequestId } from '../../../../lib/use-request-id';
import { AccountFields, INVALID_BALANCE, NameField, readAccount } from './cadastros/add-forms';
import { ParentField, readCategory } from './cadastros/category-forms';
import { CardFields, readCard } from './cadastros/card-fields';
import { ContactFields, sendContact } from './clientes/contact-forms';
import { byId } from './options';

interface Item {
  id: string;
  name: string;
}

interface PickerProps {
  label: string;
  name: string;
  /** O que dá para escolher: só os ativos e o que já está escolhido. */
  items: Item[];
  /** Escolha ao abrir. Sem ela, a primeira opção ou, se `optional`, nenhuma. */
  initial?: string | undefined;
  optional?: boolean;
  /** Primeira linha da lista, para obrigar a pessoa a escolher. */
  placeholder?: string | undefined;
  /** Botão e título da janela de cadastro. */
  addLabel: string;
  hint?: string | undefined;
  fields: ReactNode;
  create: (id: string, data: FormData) => Promise<ActionResult>;
  onChange?: ((id: string) => void) | undefined;
}

/** Lista de seleção que também cadastra. O que foi cadastrado já fica escolhido. */
export function Picker({
  label,
  name,
  items,
  initial,
  optional = false,
  placeholder,
  addLabel,
  hint,
  fields,
  create,
  onChange,
}: PickerProps) {
  const router = useRouter();
  const withRequestId = useRequestId();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(initial);
  // O que acabou de ser cadastrado aparece antes de a tela ser atualizada.
  const [added, setAdded] = useState<Item[]>([]);
  const all = [...items, ...added.filter(({ id }) => !items.some((item) => item.id === id))];
  const choose = (id: string) => {
    setValue(id);
    onChange?.(id);
  };
  return (
    <div className="flex flex-col items-start gap-1">
      {all.length > 0 || optional ? (
        <div className="w-full">
          <SelectField
            label={label}
            name={name}
            required={!optional}
            options={{
              ...(optional && { '': 'Não informar' }),
              ...(placeholder && { '': placeholder }),
              ...byId(all),
            }}
            {...(hint && { hint })}
            value={value ?? (optional || placeholder ? '' : all[0]?.id)}
            onChange={(event) => choose(event.target.value)}
          />
        </div>
      ) : (
        <p className="font-medium">{label}</p>
      )}
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={`${linkClass} min-h-11`}
      >
        {addLabel}
      </button>
      {open && (
        <Dialog title={addLabel} onClose={() => setOpen(false)}>
          <Form
            submitLabel="Cadastrar"
            submit={(data) =>
              withRequestId(async (id) => {
                const result = await create(id, data);
                if (result.ok) {
                  setAdded([...added, { id, name: text(data, 'name') }]);
                  choose(id);
                }
                return result;
              })
            }
            onSuccess={() => {
              setOpen(false);
              router.refresh();
            }}
          >
            {fields}
          </Form>
        </Dialog>
      )}
    </div>
  );
}

interface CompanyProps {
  companyId: string;
}

export function CategoryPicker({
  companyId,
  kind,
  categories,
  current,
}: CompanyProps & { kind: CategoryKind; categories: Category[]; current?: Item }) {
  return (
    <Picker
      key={kind}
      label="Categoria"
      name="categoryId"
      items={withCurrent(
        placeCategories(categories)
          .filter((category) => category.kind === kind)
          .map(({ id, path }) => ({ id, name: path })),
        current,
      )}
      initial={current?.id}
      addLabel={`Nova categoria de ${kind === 'EXPENSE' ? 'despesa' : 'receita'}`}
      fields={
        <>
          <NameField
            hint={
              kind === 'EXPENSE' ? 'Por exemplo, Aluguel ou Combustível.' : 'Por exemplo, Vendas.'
            }
          />
          <ParentField categories={categories} kind={kind} />
        </>
      }
      create={(id, data) => createCategory(companyId, { id, kind, ...readCategory(data) })}
    />
  );
}

export function ContactPicker({
  companyId,
  kind,
  contacts,
  current,
  initial = current?.id,
  required = false,
  supplierTerms = false,
  onChange,
}: CompanyProps & {
  kind: CategoryKind;
  contacts: Contact[];
  current?: Item | null;
  initial?: string | undefined;
  required?: boolean;
  /** Em compras, o cadastro também pergunta o pedido mínimo e o frete. */
  supplierTerms?: boolean;
  onChange?: (id: string) => void;
}) {
  const label = kind === 'EXPENSE' ? 'Fornecedor' : 'Cliente';
  return (
    <Picker
      label={required ? label : `${label}, se quiser`}
      name="contactId"
      items={withCurrent(contacts, current)}
      initial={initial}
      optional={!required}
      placeholder={required ? 'Escolha' : undefined}
      addLabel={`Novo ${label.toLowerCase()}`}
      fields={<ContactFields supplier={kind === 'EXPENSE' && supplierTerms} />}
      create={(id, data) =>
        sendContact(data, (contact) =>
          createContact(companyId, {
            id,
            ...contact,
            isCustomer: kind === 'INCOME',
            isSupplier: kind === 'EXPENSE',
          }),
        )
      }
      onChange={onChange}
    />
  );
}

/** `place` separa o caixa dos bancos. Sem ele, valem todas as contas. */
export function AccountPicker({
  companyId,
  label,
  place,
  accounts,
  current,
  today,
}: CompanyProps & {
  label: string;
  place?: 'cash' | 'bank';
  accounts: Account[];
  current?: Item;
  today: string;
}) {
  const isCash = place === 'cash';
  return (
    <Picker
      key={place}
      label={label}
      name="accountId"
      items={withCurrent(
        accounts.filter(({ kind }) => !place || (kind === 'CASH') === isCash),
        current,
      )}
      initial={current?.id}
      addLabel={isCash ? 'Novo caixa' : place ? 'Novo banco' : 'Novo caixa ou banco'}
      fields={<AccountFields place={place} today={today} />}
      create={async (id, data) => {
        const account = readAccount(data);
        return account ? createAccount(companyId, { id, ...account }) : INVALID_BALANCE;
      }}
    />
  );
}

export function CardPicker({
  companyId,
  cards,
  onChange,
  onCreate,
}: CompanyProps & {
  cards: Card[];
  onChange: (id: string) => void;
  onCreate: (card: Card) => void;
}) {
  return (
    <Picker
      label="Qual cartão?"
      name="cardId"
      items={cards}
      onChange={onChange}
      addLabel="Novo cartão"
      fields={<CardFields />}
      create={async (id, data) => {
        const card = { id, ...readCard(data) };
        const result = await createCard(companyId, card);
        if (result.ok) onCreate({ ...card, archived: false });
        return result;
      }}
    />
  );
}

/** O que está no registro continua na lista, mesmo arquivado depois. */
export function withCurrent(items: Item[], current: Item | null | undefined): Item[] {
  return !current || items.some(({ id }) => id === current.id) ? items : [current, ...items];
}
