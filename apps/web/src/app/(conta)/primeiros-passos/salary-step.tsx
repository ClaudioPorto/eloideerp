'use client';

import { PayFields, submitPay } from '../../../components/pay-fields';
import { ownerPayOf } from '../../../lib/salary';
import type { OwnerDefaults } from '../../../lib/owner-pay';
import type { DriverGoal } from '../../../lib/session';
import { useSetupStore } from './setup-store';
import { StepForm, type StepProps } from './step-form';

/** O salário do dono e os dias de trabalho: deles saem os encargos, a meta e os km do ano. No MEI, o dono vira colaborador. */
export function SalaryStep({
  next,
  goal,
  owner,
}: StepProps & { goal: DriverGoal | null; owner: OwnerDefaults | null }) {
  const store = useSetupStore();
  return (
    <StepForm
      next={next}
      submit={submitPay(store.setPay)}
      {...(goal?.monthlyIncome == null && { skip: 'Não sei agora' })}
    >
      <PayFields pay={ownerPayOf(goal)} daysPerMonth={goal?.daysPerMonth ?? null} owner={owner} />
    </StepForm>
  );
}
