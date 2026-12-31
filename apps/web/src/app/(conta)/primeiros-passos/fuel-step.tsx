'use client';

import type { Product, Vehicle } from '../../../lib/session';
import { OneFuel, readFuels } from '../(erp)/vendas/veiculos/fuel-fields';
import { useSetupStore } from './setup-store';
import { problem, StepForm, type StepProps } from './step-form';

interface FuelStepProps extends StepProps {
  vehicle: Vehicle;
  /** Itens ativos do cadastro, que podem dizer o preço. */
  products: Product[];
}

export function FuelStep({ next, vehicle, products }: FuelStepProps) {
  const store = useSetupStore();
  const { id, name, plate, fuels } = vehicle;
  const [main] = fuels;
  return (
    <StepForm
      next={next}
      submit={async (data) => {
        const typed = readFuels(data);
        if (typeof typed === 'string') return problem(typed);
        return store.changeVehicle(id, { name, plate, fuels: typed });
      }}
    >
      <input type="hidden" name="mainFuel" value={main.fuel} />
      {fuels.map((current) => (
        <OneFuel
          key={current.fuel}
          fuel={current.fuel}
          current={current}
          products={products}
          required={current === main}
        />
      ))}
      {fuels.length > 1 && (
        <p className="text-sm">
          Só o primeiro, o que você mais usa, é obrigatório. Com os outros, o sistema mostra qual
          compensa.
        </p>
      )}
    </StepForm>
  );
}
