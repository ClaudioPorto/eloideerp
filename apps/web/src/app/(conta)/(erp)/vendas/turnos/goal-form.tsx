'use client';

import { AddForm } from '../../../../../components/add-form';
import { Field, text } from '../../../../../components/form';
import { InlineForm } from '../../../../../components/inline-form';
import type { ActionResult } from '../../../../../lib/api-client';
import { parseReais } from '../../../../../lib/money';
import { typedAmount } from '../../../../../lib/quote';
import { setDriverGoal } from '../../../../../lib/sales-client';
import type { DriverGoal } from '../../../../../lib/session';

/** Define ou muda a meta. É a mesma do app. */
export function GoalForm({ companyId, goal }: { companyId: string; goal: DriverGoal }) {
  const submit = async (data: FormData): Promise<ActionResult> => {
    const monthlyIncome = parseReais(text(data, 'monthlyIncome'));
    if (monthlyIncome === null) {
      return { ok: false, message: 'Informe quanto quer ganhar em reais, como 3.000,00.' };
    }
    const days = text(data, 'daysPerMonth').trim();
    if (!/^\d{1,2}$/.test(days)) {
      return { ok: false, message: 'Informe os dias só com números, como 22.' };
    }
    return setDriverGoal(companyId, { monthlyIncome, daysPerMonth: Number(days) });
  };
  const { monthlyIncome, daysPerMonth } = goal;
  const fields = (
    <>
      <Field
        label="Quanto quer ganhar por mês, além das contas (R$)"
        name="monthlyIncome"
        inputMode="decimal"
        autoComplete="off"
        autoFocus
        maxLength={24}
        defaultValue={monthlyIncome === null ? '' : typedAmount(monthlyIncome)}
      />
      <Field
        label="Quantos dias trabalha por mês"
        name="daysPerMonth"
        inputMode="numeric"
        autoComplete="off"
        maxLength={2}
        defaultValue={daysPerMonth ?? ''}
      />
    </>
  );
  return monthlyIncome === null ? (
    <AddForm label="Definir a meta" submit={submit}>
      {fields}
    </AddForm>
  ) : (
    <InlineForm label="Mudar" item="a meta" submitLabel="Salvar" submit={submit}>
      {fields}
    </InlineForm>
  );
}
