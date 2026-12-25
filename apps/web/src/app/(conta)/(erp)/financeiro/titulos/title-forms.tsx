'use client';

import { AddForm } from '../../../../../components/add-form';
import { Field, SelectField, text } from '../../../../../components/form';
import { InlineForm } from '../../../../../components/inline-form';
import type { ActionResult } from '../../../../../lib/api-client';
import { cancelInstallments, cancelTitle, settleTitle } from '../../../../../lib/financial-client';
import { parseReais } from '../../../../../lib/money';
import type { Account, Category, Contact, Title } from '../../../../../lib/session';
import { useRequestId } from '../../../../../lib/use-request-id';
import { byId, categoryGroups, INVALID_AMOUNT } from '../options';
import { ContactField, InstallmentFields, saveTitle } from '../title-fields';

interface AddTitleProps {
  companyId: string;
  categories: Category[];
  /** Só os ativos. */
  contacts: Contact[];
  /** Cliente ou fornecedor já escolhido na tela. */
  contactId: string | undefined;
  today: string;
}

export function AddTitle({ companyId, categories, contacts, contactId, today }: AddTitleProps) {
  const withRequestId = useRequestId();
  return (
    <AddForm
      label="Adicionar valor a pagar ou a receber"
      submit={async (data) => {
        const amount = parseReais(text(data, 'amount'));
        if (amount === null) return INVALID_AMOUNT;
        return withRequestId((id) => saveTitle(companyId, id, amount, data));
      }}
    >
      <Field label="Descrição" name="description" autoComplete="off" autoFocus maxLength={140} />
      <SelectField label="Categoria" name="categoryId" groups={categoryGroups(categories)} />
      <ContactField contacts={contacts} defaultValue={contactId} />
      <Field label="Valor total (R$)" name="amount" autoComplete="off" maxLength={24} />
      <InstallmentFields />
      <Field
        label="Data da venda ou da compra"
        name="competenceDate"
        type="date"
        autoComplete="off"
        defaultValue={today}
      />
    </AddForm>
  );
}

interface TitleActionProps {
  companyId: string;
  title: Title;
}

interface SettleTitleProps extends TitleActionProps {
  accounts: Account[];
  today: string;
}

export function SettleTitle({ companyId, title, accounts, today }: SettleTitleProps) {
  const withRequestId = useRequestId();
  return (
    <InlineForm
      label={title.kind === 'EXPENSE' ? 'Registrar pagamento' : 'Registrar recebimento'}
      item={`de ${title.description}`}
      submitLabel="Confirmar"
      submit={async (data) => {
        const amount = parseReais(text(data, 'amount'));
        const lateFee = parseReais(text(data, 'lateFee') || '0');
        const discount = parseReais(text(data, 'discount') || '0');
        if (amount === null || lateFee === null || discount === null) return INVALID_AMOUNT;
        return withRequestId((id) =>
          settleTitle(companyId, title.id, {
            id,
            amount,
            lateFee,
            discount,
            accountId: text(data, 'accountId'),
            paymentDate: text(data, 'paymentDate'),
          }),
        );
      }}
    >
      <Field
        label={title.kind === 'EXPENSE' ? 'Valor pago (R$)' : 'Valor recebido (R$)'}
        name="amount"
        autoComplete="off"
        autoFocus
        maxLength={24}
        defaultValue={title.openAmount.replace('.', ',')}
        hint="Pode ser só uma parte. O resto continua em aberto."
      />
      <Field
        label="Juros e multa (R$), se houver"
        name="lateFee"
        autoComplete="off"
        required={false}
        maxLength={24}
        hint="Quanto do valor acima é juros e multa."
      />
      <Field
        label="Desconto (R$), se houver"
        name="discount"
        autoComplete="off"
        required={false}
        maxLength={24}
        hint="Quanto foi abatido da dívida, além do valor acima."
      />
      <SelectField label="Conta" name="accountId" options={byId(accounts)} />
      <Field
        label="Data do pagamento"
        name="paymentDate"
        type="date"
        autoComplete="off"
        defaultValue={today}
        max={today}
      />
    </InlineForm>
  );
}

export function CancelTitle({ companyId, title }: TitleActionProps) {
  return (
    <CancelForm
      label={title.installmentPlanId ? 'Cancelar esta parcela' : 'Cancelar'}
      item={title.description}
      hint="Use quando o registro estiver errado. Não pode ser desfeito."
      cancel={(reason) => cancelTitle(companyId, title.id, reason)}
    />
  );
}

interface CancelInstallmentsProps extends TitleActionProps {
  planId: string;
}

export function CancelInstallments({ companyId, title, planId }: CancelInstallmentsProps) {
  return (
    <CancelForm
      label="Cancelar todas as parcelas"
      item={`junto com ${title.description}`}
      hint="Vale para todas as parcelas desta venda ou compra. Não pode ser desfeito."
      cancel={(reason) => cancelInstallments(companyId, planId, reason)}
    />
  );
}

interface CancelFormProps {
  label: string;
  item: string;
  hint: string;
  cancel: (reason: string) => Promise<ActionResult>;
}

function CancelForm({ label, item, hint, cancel }: CancelFormProps) {
  return (
    <InlineForm
      label={label}
      item={item}
      submitLabel="Confirmar cancelamento"
      submit={(data) => cancel(text(data, 'reason'))}
    >
      <Field
        label="Motivo do cancelamento"
        name="reason"
        autoComplete="off"
        autoFocus
        maxLength={140}
        hint={hint}
      />
    </InlineForm>
  );
}
