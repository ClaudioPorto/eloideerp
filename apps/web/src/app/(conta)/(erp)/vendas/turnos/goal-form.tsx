'use client';

import { AddForm } from '../../../../../components/add-form';
import { InlineForm } from '../../../../../components/inline-form';
import { PayFields, submitPay } from '../../../../../components/pay-fields';
import type { OwnerDefaults } from '../../../../../lib/owner-pay';
import { ownerPayOf } from '../../../../../lib/salary';
import { savePay } from '../../../../../lib/sales-client';
import type { DriverGoal } from '../../../../../lib/session';

interface GoalFormProps {
  companyId: string;
  goal: DriverGoal;
  /** Nulo fora do MEI. */
  owner: OwnerDefaults | null;
}

/** Informa ou muda o salário do dono e os dias de trabalho. São os mesmos do app. */
export function GoalForm({ companyId, goal, owner }: GoalFormProps) {
  const submit = submitPay((pay) => savePay(companyId, pay));
  const fields = (
    <PayFields pay={ownerPayOf(goal)} daysPerMonth={goal.daysPerMonth} owner={owner} autoFocus />
  );
  return goal.monthlyIncome === null ? (
    <AddForm label="Informar salário e dias" submit={submit}>
      {fields}
    </AddForm>
  ) : (
    <InlineForm label="Mudar" item="o salário e os dias" submitLabel="Salvar" submit={submit}>
      {fields}
    </InlineForm>
  );
}
