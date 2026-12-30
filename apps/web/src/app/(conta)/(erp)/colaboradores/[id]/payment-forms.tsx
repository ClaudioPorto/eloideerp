'use client';

import { AddForm } from '../../../../../components/add-form';
import { Field, text } from '../../../../../components/form';
import { InlineForm } from '../../../../../components/inline-form';
import { TotalBox } from '../../../../../components/summary';
import type { monthlyOf } from '../../../../../lib/collaborators';
import { createRecurring } from '../../../../../lib/financial-client';
import { formatReais, parseReais } from '../../../../../lib/money';
import { payCommissions, undoCommissionPayment } from '../../../../../lib/sales-client';
import type { Category } from '../../../../../lib/session';
import { useRequestId } from '../../../../../lib/use-request-id';
import { INVALID_AMOUNT } from '../../financeiro/options';
import { CategoryPicker } from '../../financeiro/picker';
import {
  PurchaseFields,
  type PurchaseOptions,
  readPurchase,
} from '../../financeiro/purchase-fields';

const MAX_DESCRIPTION = 140;

interface TargetProps {
  companyId: string;
  collaboratorId: string;
}

interface AddMonthlyProps extends TargetProps {
  monthly: NonNullable<ReturnType<typeof monthlyOf>>;
  /** Só as ativas. */
  categories: Category[];
}

/** Salário ou aluguel do espaço: vira uma conta fixa. */
export function AddMonthly({ companyId, collaboratorId, monthly, categories }: AddMonthlyProps) {
  const withRequestId = useRequestId();
  const { kind, label, description } = monthly;
  return (
    <AddForm
      label={label}
      submit={async (data) => {
        const amount = parseReais(text(data, 'amount'));
        if (amount === null) return INVALID_AMOUNT;
        const dueDate = text(data, 'dueDate');
        return withRequestId((id) =>
          createRecurring(companyId, {
            ...{ id, amount, dueDate, competenceDate: dueDate, cardId: null },
            categoryId: text(data, 'categoryId'),
            description: description.slice(0, MAX_DESCRIPTION),
            contactId: collaboratorId,
          }),
        );
      }}
    >
      <Field
        label="Valor por mês (R$)"
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        maxLength={24}
      />
      <Field
        label="Primeiro vencimento"
        name="dueDate"
        type="date"
        autoComplete="off"
        hint="O dia se repete nos outros meses."
      />
      <CategoryPicker companyId={companyId} kind={kind} categories={categories} />
    </AddForm>
  );
}

interface PayCommissionsProps extends TargetProps {
  /** Todos os que a tela mostra: o total é a soma deles. */
  appointmentIds: string[];
  total: string;
  today: string;
  purchase: PurchaseOptions;
}

export function PayCommissions({
  companyId,
  collaboratorId,
  appointmentIds,
  total,
  today,
  purchase,
}: PayCommissionsProps) {
  const withRequestId = useRequestId();
  return (
    <AddForm
      label="Pagar comissão"
      submitLabel="Registrar no Financeiro"
      submit={(data) =>
        withRequestId((id) =>
          payCommissions(companyId, collaboratorId, {
            ...{ id, appointmentIds },
            expense: { ...readPurchase(data), id, amount: total },
          }),
        )
      }
    >
      <TotalBox label="Comissão" value={formatReais(total)} />
      <PurchaseFields companyId={companyId} today={today} event="comissão" {...purchase} />
    </AddForm>
  );
}

export const UndoPayment = ({
  companyId,
  collaboratorId,
  id,
  date,
}: TargetProps & { id: string; date: string }) => (
  <InlineForm
    label="Desfazer"
    look="reverse"
    item={`comissão de ${date}`}
    submitLabel="Confirmar"
    submit={() => undoCommissionPayment(companyId, collaboratorId, id)}
  >
    <p>A despesa sai do Financeiro, e os serviços voltam a esperar pagamento.</p>
  </InlineForm>
);
