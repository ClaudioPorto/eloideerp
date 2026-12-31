'use client';

import { PayFields, submitPay } from '../../../components/pay-fields';
import { ownerPayOf } from '../../../lib/salary';
import type { DriverGoal } from '../../../lib/session';
import { useSetupStore } from './setup-store';
import { StepForm, type StepProps } from './step-form';

/** O salário do dono e os dias de trabalho: deles saem os encargos, a meta e os km do ano. */
export function SalaryStep({ next, goal }: StepProps & { goal: DriverGoal | null }) {
  const store = useSetupStore();
  return (
    <StepForm
      next={next}
      submit={submitPay(store.setPay)}
      {...(goal?.monthlyIncome == null && { skip: 'Não sei agora' })}
    >
      <PayFields pay={ownerPayOf(goal)} daysPerMonth={goal?.daysPerMonth ?? null} />
    </StepForm>
  );
}
