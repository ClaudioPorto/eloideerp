'use client';

import type { ActionResult } from '../lib/api-client';
import { parseHours, parsePercent, PERCENT_MESSAGE } from '../lib/profit';
import { typedAmount } from '../lib/quote';
import { saveProfitGoal } from '../lib/sales-client';
import type { ProfitGoal } from '../lib/session';
import { AddForm } from './add-form';
import { Field, text } from './form';
import { InlineForm } from './inline-form';

interface ProfitFormProps {
  companyId: string;
  goal: Pick<ProfitGoal, 'profitPercent' | 'hoursPerDay'>;
  /** As horas só servem para quem cobra pelos km. */
  asksHours: boolean;
}

/** Informa ou muda o lucro que a empresa quer e, para quem dirige, as horas por dia. */
export function ProfitForm({ companyId, goal, asksHours }: ProfitFormProps) {
  async function submit(data: FormData): Promise<ActionResult> {
    const profitPercent = parsePercent(text(data, 'profitPercent'));
    if (profitPercent === null) return { ok: false, message: PERCENT_MESSAGE };
    if (!asksHours) return saveProfitGoal(companyId, { profitPercent });
    const hoursPerDay = parseHours(text(data, 'hoursPerDay'));
    if (hoursPerDay === null) {
      return { ok: false, message: 'Informe as horas de trabalho por dia, até 24, como 8 ou 7,5.' };
    }
    return saveProfitGoal(companyId, { profitPercent, hoursPerDay });
  }
  const { profitPercent, hoursPerDay } = goal;
  const fields = (
    <>
      <Field
        label="Lucro desejado sobre o custo (%)"
        name="profitPercent"
        inputMode="decimal"
        autoComplete="off"
        autoFocus
        maxLength={8}
        defaultValue={profitPercent === null ? '' : typedAmount(profitPercent)}
        hint="Com 30, o que custa R$ 1,00 é vendido por R$ 1,30. É o que fica para a empresa, além do seu salário."
      />
      {asksHours && (
        <Field
          label="Quantas horas trabalha por dia"
          name="hoursPerDay"
          inputMode="decimal"
          autoComplete="off"
          maxLength={5}
          defaultValue={hoursPerDay === null ? '' : typedAmount(hoursPerDay)}
          hint="Para saber quanto ganhar por hora e por minuto. Conte também o tempo de espera."
        />
      )}
    </>
  );
  return profitPercent === null ? (
    <AddForm label="Definir lucro desejado" submit={submit}>
      {fields}
    </AddForm>
  ) : (
    <InlineForm label="Mudar" item="o lucro desejado" submitLabel="Salvar" submit={submit}>
      {fields}
    </InlineForm>
  );
}
