'use client';

import type { Vehicle } from '../../../lib/session';
import { CostFields, sendCosts } from '../(erp)/vendas/veiculos/[id]/fixed-costs';
import { StepForm, type StepProps } from './step-form';

export function CostsStep({ companyId, next, vehicle }: StepProps & { vehicle: Vehicle }) {
  return (
    <StepForm
      next={next}
      submit={(data) => sendCosts(data, { companyId, vehicle })}
      {...(!vehicle.fixedCosts && { skip: 'Não sei agora' })}
    >
      <CostFields costs={vehicle.fixedCosts} autoFocus={false} />
    </StepForm>
  );
}
