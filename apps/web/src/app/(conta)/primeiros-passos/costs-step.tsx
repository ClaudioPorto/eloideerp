'use client';

import type { Vehicle } from '../../../lib/session';
import {
  CostFields,
  type PayReference,
  readCosts,
} from '../(erp)/vendas/veiculos/[id]/fixed-costs';
import { useSetupStore } from './setup-store';
import { problem, StepForm, type StepProps } from './step-form';

interface CostsStepProps extends StepProps, PayReference {
  vehicle: Vehicle;
}

export function CostsStep({ next, vehicle, pay, daysPerMonth }: CostsStepProps) {
  const store = useSetupStore();
  return (
    <StepForm
      next={next}
      submit={async (data) => {
        const fixedCosts = readCosts(data);
        if (typeof fixedCosts === 'string') return problem(fixedCosts);
        return store.changeVehicle(vehicle.id, { fixedCosts });
      }}
      {...(!vehicle.fixedCosts && { skip: 'Não sei agora' })}
    >
      <CostFields
        costs={vehicle.fixedCosts}
        pay={pay}
        daysPerMonth={daysPerMonth}
        autoFocus={false}
      />
    </StepForm>
  );
}
