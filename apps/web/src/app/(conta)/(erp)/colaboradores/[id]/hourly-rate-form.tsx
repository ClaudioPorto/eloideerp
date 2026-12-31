'use client';

import { AddForm } from '../../../../../components/add-form';
import { Field, SelectField, text } from '../../../../../components/form';
import { formatHours, parseHours, WORK_AS } from '../../../../../lib/hourly-rate';
import { parseReais } from '../../../../../lib/money';
import { saveRatePlan } from '../../../../../lib/sales-client';
import type { RatePlan, SelfEmployedKind } from '../../../../../lib/session';
import { INVALID_AMOUNT } from '../../financeiro/options';

interface HourlyRateFormProps {
  companyId: string;
  collaboratorId: string;
  label: string;
  /** O que já foi informado ou a sugestão. */
  plan: Omit<RatePlan, 'desiredPay'> & Partial<Pick<RatePlan, 'desiredPay'>>;
}

const typed = (amount: string) => amount.replace('.', ',');

export const HourlyRateForm = ({ companyId, collaboratorId, label, plan }: HourlyRateFormProps) => (
  <AddForm
    label={label}
    submitLabel="Calcular"
    submit={async (data) => {
      const desiredPay = parseReais(text(data, 'desiredPay'));
      const workExpenses = parseReais(text(data, 'workExpenses') || '0');
      if (desiredPay === null || workExpenses === null) return INVALID_AMOUNT;
      const hoursPerDay = parseHours(text(data, 'hoursPerDay'));
      if (hoursPerDay === null) {
        return { ok: false, message: 'Digite as horas por dia, como 8 ou 7,5.' };
      }
      return saveRatePlan(companyId, collaboratorId, {
        ...{ desiredPay, workExpenses, hoursPerDay },
        workAs: text(data, 'workAs') as SelfEmployedKind,
        daysPerMonth: Number(text(data, 'daysPerMonth')),
      });
    }}
  >
    <Field
      label="Quanto quer ganhar por mês (R$)"
      name="desiredPay"
      inputMode="decimal"
      autoComplete="off"
      maxLength={24}
      defaultValue={plan.desiredPay ? typed(plan.desiredPay) : ''}
      hint="O que deve sobrar para a pessoa, já sem impostos e gastos."
    />
    <Field
      label="Dias trabalhados no mês"
      name="daysPerMonth"
      type="number"
      min={1}
      max={31}
      autoComplete="off"
      defaultValue={plan.daysPerMonth}
    />
    <Field
      label="Horas por dia"
      name="hoursPerDay"
      autoComplete="off"
      maxLength={5}
      defaultValue={formatHours(plan.hoursPerDay)}
      hint="Conte só as horas que dá para cobrar."
    />
    <SelectField
      label="Como a pessoa trabalha"
      name="workAs"
      options={WORK_AS}
      defaultValue={plan.workAs}
    />
    <Field
      label="Gastos do trabalho por mês (R$), se tiver"
      name="workExpenses"
      inputMode="decimal"
      autoComplete="off"
      required={false}
      maxLength={24}
      defaultValue={Number(plan.workExpenses) > 0 ? typed(plan.workExpenses) : ''}
      hint="Material, transporte e aluguel do espaço."
    />
  </AddForm>
);
