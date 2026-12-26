'use client';

import { text } from '../../../../components/form';
import { InlineForm } from '../../../../components/inline-form';
import { editEntry, editInvoicePayment, editTitle } from '../../../../lib/financial-client';
import type { InvoicePayment } from '../../../../lib/invoices';
import type { Account, Category, Contact, Entry, Title } from '../../../../lib/session';
import { AccountPicker, CategoryPicker, ContactPicker } from './picker';

/** O que dá para escolher na edição: só os ativos. */
export interface Registry {
  companyId: string;
  accounts: Account[];
  categories: Category[];
  contacts: Contact[];
  today: string;
}

type EditableEntry = Pick<
  Entry,
  'id' | 'kind' | 'description' | 'account' | 'category' | 'contact' | 'titleId' | 'invoicePayment'
>;

/** Troca a conta, a categoria e o cliente. O valor e as datas não mudam. */
export function EditEntry({ registry, entry }: { registry: Registry; entry: EditableEntry }) {
  const { companyId } = registry;
  const { id, account, invoicePayment } = entry;
  return (
    <InlineForm
      label="Editar"
      look="edit"
      item={entry.description}
      submitLabel="Salvar"
      submit={(data) =>
        editEntry(companyId, id, {
          // A conta de uma compra no cartão é a do pagamento da fatura.
          accountId: invoicePayment ? account.id : text(data, 'accountId'),
          ...readClassification(data),
        })
      }
    >
      {!invoicePayment && <AccountPicker {...registry} label="Caixa ou banco" current={account} />}
      <Classification registry={registry} record={entry} />
      <p className="text-sm">
        O valor e as datas não mudam. Para corrigi-los, estorne e registre de novo.
      </p>
    </InlineForm>
  );
}

type EditableTitle = Pick<
  Title,
  'id' | 'kind' | 'description' | 'category' | 'contact' | 'installmentPlanId'
>;

export function EditTitle({ registry, title }: { registry: Registry; title: EditableTitle }) {
  return (
    <InlineForm
      label="Editar"
      look="edit"
      item={title.description}
      submitLabel="Salvar"
      submit={(data) => editTitle(registry.companyId, title.id, readClassification(data))}
    >
      <Classification registry={registry} record={title} />
      {title.installmentPlanId && <p className="text-sm">Vale para todas as parcelas.</p>}
    </InlineForm>
  );
}

/** A fatura inteira sai de uma conta só. */
export function EditInvoicePayment({
  registry,
  payment,
}: {
  registry: Registry;
  payment: Pick<InvoicePayment, 'id' | 'card' | 'description' | 'account'>;
}) {
  return (
    <InlineForm
      label="Editar"
      look="edit"
      item={payment.description}
      submitLabel="Salvar"
      submit={(data) =>
        editInvoicePayment(registry.companyId, payment.card.id, payment.id, text(data, 'accountId'))
      }
    >
      <AccountPicker {...registry} label="De onde saiu o dinheiro?" current={payment.account} />
    </InlineForm>
  );
}

const readClassification = (data: FormData) => ({
  categoryId: text(data, 'categoryId'),
  contactId: text(data, 'contactId') || null,
});

function Classification({
  registry: { companyId, categories, contacts },
  record: { kind, category, contact },
}: {
  registry: Registry;
  record: Pick<Entry, 'kind' | 'category' | 'contact'>;
}) {
  return (
    <>
      <CategoryPicker
        companyId={companyId}
        kind={kind}
        categories={categories}
        current={category}
      />
      <ContactPicker companyId={companyId} kind={kind} contacts={contacts} current={contact} />
    </>
  );
}
