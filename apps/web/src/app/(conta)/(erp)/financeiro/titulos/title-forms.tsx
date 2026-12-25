'use client';

import { AddForm } from '../../../../../components/add-form';
import { Field, SelectField, text } from '../../../../../components/form';
import { InlineForm } from '../../../../../components/inline-form';
import type { ActionResult } from '../../../../../lib/api-client';
import {
  cancelInstallments,
  cancelTitle,
  createInstallments,
  createTitle,
  settleTitle,
} from '../../../../../lib/financial-client';
import { parseReais } from '../../../../../lib/money';
import type { Account, Category, Contact, Title } from '../../../../../lib/session';
import { useRequestId } from '../../../../../lib/use-request-id';
import { byId, categoryGroups, INVALID_AMOUNT } from '../options';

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
        const installments = Number(text(data, 'installments'));
        return withRequestId((id) => {
          const title = {
            id,
            categoryId: text(data, 'categoryId'),
            amount,
            description: text(data, 'description'),
            competenceDate: text(data, 'competenceDate'),
            dueDate: text(data, 'dueDate'),
            contactId: text(data, 'contactId') || null,
          };
          return installments > 1
            ? createInstallments(companyId, { ...title, installments })
            : createTitle(companyId, title);
        });
      }}
    >
      <Field label="Descrição" name="description" autoComplete="off" autoFocus maxLength={140} />
      <SelectField label="Categoria" name="categoryId" groups={categoryGroups(categories)} />
      {contacts.length > 0 && (
        <SelectField
          label="Cliente ou fornecedor, se quiser"
          name="contactId"
          required={false}
          defaultValue={contactId}
          options={{ '': 'Não informar', ...byId(contacts) }}
        />
      )}
      <Field label="Valor total (R$)" name="amount" autoComplete="off" maxLength={24} />
      <Field
        label="Número de parcelas"
        name="installments"
        type="number"
        inputMode="numeric"
        autoComplete="off"
        min={1}
        max={60}
        defaultValue={1}
        hint="Deixe 1 se não for parcelado."
      />
      <Field
        label="Vencimento"
        name="dueDate"
        type="date"
        autoComplete="off"
        hint="Se for parcelado, é o da primeira. As outras vencem uma por mês, no mesmo dia."
      />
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
