'use client';

import { useState } from 'react';
import { Field, text } from '../../../components/form';
import type { FuelData } from '../../../lib/sales-client';
import type { Fuel, Vehicle } from '../../../lib/session';
import { useRequestId } from '../../../lib/use-request-id';
import { formatKm, formatPlate, parseKm } from '../../../lib/vehicles';
import { FuelChoice } from '../(erp)/vendas/veiculos/fuel-fields';
import { INVALID_KM } from '../(erp)/vendas/veiculos/vehicle-forms';
import { useSetupStore } from './setup-store';
import { problem, StepForm, type StepProps } from './step-form';

export function VehicleStep({ next, vehicle }: StepProps & { vehicle?: Vehicle }) {
  const store = useSetupStore();
  // O km do painel só muda enquanto o veículo não foi salvo.
  const isNew = !vehicle || store.canChangeOdometer;
  const withRequestId = useRequestId();
  const [chosen, setChosen] = useState<Fuel[]>(
    vehicle?.fuels.map(({ fuel }) => fuel) ?? ['GASOLINE'],
  );
  return (
    <StepForm
      next={next}
      submit={async (data) => {
        if (chosen.length === 0) return problem('Escolha pelo menos um combustível.');
        const main = text(data, 'mainFuel');
        const vehicleData = {
          name: text(data, 'name'),
          plate: text(data, 'plate').trim() || null,
          fuels: chosen
            .toSorted((a, b) => Number(b === main) - Number(a === main))
            .map((fuel) => fuelData(fuel, vehicle)),
        };
        if (vehicle && !isNew) return store.changeVehicle(vehicle.id, vehicleData);
        const odometer = parseKm(text(data, 'odometer'));
        if (odometer === null) return INVALID_KM;
        return withRequestId((id) =>
          store.createVehicle({ ...vehicleData, id: vehicle?.id ?? id, odometer }),
        );
      }}
    >
      <Field
        label="Nome"
        name="name"
        autoComplete="off"
        maxLength={60}
        defaultValue={vehicle?.name}
        hint="Como você chama, por exemplo, Gol branco."
      />
      <Field
        label="Placa, se quiser"
        name="plate"
        autoComplete="off"
        required={false}
        maxLength={8}
        defaultValue={vehicle?.plate ? formatPlate(vehicle.plate) : ''}
      />
      {vehicle && !isNew ? (
        <p>
          Km do painel: <strong>{formatKm(vehicle.odometer)}</strong>
        </p>
      ) : (
        <Field
          label="Km do painel hoje"
          name="odometer"
          inputMode="numeric"
          autoComplete="off"
          maxLength={9}
          defaultValue={vehicle?.odometer}
          hint="O sistema conta os km e as trocas a partir daqui."
        />
      )}
      <FuelChoice fuels={vehicle?.fuels} chosen={chosen} onChange={setChosen} />
    </StepForm>
  );
}

/** O consumo e o preço vêm na próxima etapa; quem voltou a esta não perde os que já informou. */
function fuelData(fuel: Fuel, vehicle: Vehicle | undefined): FuelData {
  const current = vehicle?.fuels.find((item) => item.fuel === fuel);
  return {
    fuel,
    consumption: current?.consumption ?? null,
    fuelPrice: current?.fuelPrice ?? null,
    productId: current?.product?.id ?? null,
  };
}
