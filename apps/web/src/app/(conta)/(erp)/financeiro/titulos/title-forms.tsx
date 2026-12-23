'use client';

import { AddForm } from '../../../../../components/add-form';
import { Field, SelectField, text } from '../../../../../components/form';
import { InlineForm } from '../../../../../components/inline-form';
import { cancelTitle, createTitle, settleTitle } from '../../../../../lib/financial-client';
import { parseReais } from '../../../../../lib/money';
import type { Account, Category, Title } from '../../../../../lib/session';
import { useRequestId } from '../../../../../lib/use-request-id';
import { byId, categoryGroups, INVALID_AMOUNT } from '../options';

interface AddTitleProps {
  companyId: string;
  categories: Category[];
  today: string;
}

export function AddTitle({ companyId, categories, today }: AddTitleProps) {
  const withRequestId = useRequestId();
  return (
    <AddForm
      label="Adicionar valor a pagar ou a receber"
      submit={async (data) => {
        const amount = parseReais(text(data, 'amount'));
        if (amount === null) return INVALID_AMOUNT;
        return withRequestId((id) =>
          createTitle(companyId, {
            id,
            categoryId: text(data, 'categoryId'),
            amount,
            description: text(data, 'description'),
            competenceDate: text(data, 'competenceDate'),
            dueDate: text(data, 'dueDate'),
          }),
        );
      }}
    >
      <Field label="Descrição" name="description" autoComplete="off" autoFocus maxLength={140} />
      <SelectField label="Categoria" name="categoryId" groups={categoryGroups(categories)} />
      <Field label="Valor (R$)" name="amount" autoComplete="off" maxLength={24} />
      <Field label="Vencimento" name="dueDate" type="date" autoComplete="off" />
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
        if (amount === null) return INVALID_AMOUNT;
        return withRequestId((id) =>
          settleTitle(companyId, title.id, {
            id,
            amount,
            accountId: text(data, 'accountId'),
            paymentDate: text(data, 'paymentDate'),
          }),
        );
      }}
    >
      <Field
        label="Valor (R$)"
        name="amount"
        autoComplete="off"
        autoFocus
        maxLength={24}
        defaultValue={title.openAmount.replace('.', ',')}
        hint="Pode ser só uma parte. O resto continua em aberto."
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
    <InlineForm
      label="Cancelar"
      item={title.description}
      submitLabel="Confirmar cancelamento"
      submit={(data) => cancelTitle(companyId, title.id, text(data, 'reason'))}
    >
      <Field
        label="Motivo do cancelamento"
        name="reason"
        autoComplete="off"
        autoFocus
        maxLength={140}
        hint="Use quando o registro estiver errado. Não pode ser desfeito."
      />
    </InlineForm>
  );
}
