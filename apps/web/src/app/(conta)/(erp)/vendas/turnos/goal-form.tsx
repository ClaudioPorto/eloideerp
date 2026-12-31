'use client';

import { AddForm } from '../../../../../components/add-form';
import { InlineForm } from '../../../../../components/inline-form';
import { PayFields, submitPay } from '../../../../../components/pay-fields';
import { ownerPayOf } from '../../../../../lib/salary';
import { setDriverGoal } from '../../../../../lib/sales-client';
import type { DriverGoal } from '../../../../../lib/session';

/** Informa ou muda o salário do dono e os dias de trabalho. São os mesmos do app. */
export function GoalForm({ companyId, goal }: { companyId: string; goal: DriverGoal }) {
  const submit = submitPay((pay) => setDriverGoal(companyId, pay));
  const fields = <PayFields pay={ownerPayOf(goal)} daysPerMonth={goal.daysPerMonth} autoFocus />;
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
