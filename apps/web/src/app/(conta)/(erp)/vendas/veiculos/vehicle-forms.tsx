'use client';

import { Star } from 'lucide-react';
import { useState } from 'react';
import { AddForm } from '../../../../../components/add-form';
import { Field, SelectField, text } from '../../../../../components/form';
import { FormDialog } from '../../../../../components/form-dialog';
import { RegistryActions } from '../../../../../components/registry-actions';
import { RowButton } from '../../../../../components/row-button';
import type { ActionResult } from '../../../../../lib/api-client';
import { formatQuantity, parseQuantity } from '../../../../../lib/quote';
import { changeVehicle, createVehicle, type VehicleData } from '../../../../../lib/sales-client';
import type { Fuel, Vehicle } from '../../../../../lib/session';
import { useRequestId } from '../../../../../lib/use-request-id';
import { formatPlate, FUELS, parseKm } from '../../../../../lib/vehicles';

export const invalid = (message: string): ActionResult => ({ ok: false, message });
export const INVALID_KM = invalid('Informe o km do painel, só com números, como 52300.');

/** `undefined` quando não dá para entender. Em branco é `null`. */
function optional(data: FormData, name: string): string | null | undefined {
  const typed = text(data, name).trim();
  return typed ? (parseQuantity(typed) ?? undefined) : null;
}

/** Lê o formulário e envia; sem números que dê para entender, nem envia. */
async function sendVehicle(
  data: FormData,
  send: (vehicle: VehicleData) => Promise<ActionResult>,
): Promise<ActionResult> {
  const fuel = text(data, 'fuel') as Fuel;
  const consumption = optional(data, 'consumption');
  const fuelPrice = optional(data, 'fuelPrice');
  if (consumption === undefined) {
    return invalid(`Informe os km por ${FUELS[fuel].one}, como 12 ou 12,5, ou deixe em branco.`);
  }
  if (fuelPrice === undefined) {
    return invalid('Informe o preço do combustível, como 6,19, ou deixe em branco.');
  }
  return send({
    name: text(data, 'name'),
    plate: text(data, 'plate').trim() || null,
    fuel,
    consumption,
    fuelPrice,
  });
}

export function AddVehicle({ companyId }: { companyId: string }) {
  const withRequestId = useRequestId();
  return (
    <AddForm
      label="Novo veículo"
      submit={async (data) => {
        const odometer = parseKm(text(data, 'odometer'));
        if (odometer === null) return INVALID_KM;
        return withRequestId((id) =>
          sendVehicle(data, (vehicle) => createVehicle(companyId, { ...vehicle, id, odometer })),
        );
      }}
    >
      <VehicleFields>
        <Field
          label="Km do painel hoje"
          name="odometer"
          inputMode="numeric"
          autoComplete="off"
          maxLength={9}
        />
      </VehicleFields>
    </AddForm>
  );
}

interface VehicleProps {
  companyId: string;
  vehicle: Vehicle;
}

export function VehicleActions({ companyId, vehicle }: VehicleProps) {
  const { id, name, isMain, archived } = vehicle;
  return (
    <>
      {!isMain && !archived && <MakeMain companyId={companyId} vehicle={vehicle} />}
      <RegistryActions
        name={name}
        archived={archived}
        editLabel="Editar"
        submitLabel="Salvar"
        submit={(data) => sendVehicle(data, (change) => changeVehicle(companyId, id, change))}
        archive={(archived) => changeVehicle(companyId, id, { archived })}
      >
        <VehicleFields vehicle={vehicle} />
      </RegistryActions>
    </>
  );
}

function MakeMain({ companyId, vehicle: { id, name } }: VehicleProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <RowButton icon={Star} label="Tornar principal" item={name} onClick={() => setOpen(true)} />
      {open && (
        <FormDialog
          title={`Tornar ${name} o principal`}
          submitLabel="Confirmar"
          submit={() => changeVehicle(companyId, id, { isMain: true })}
          onClose={() => setOpen(false)}
        >
          <p>
            Ele já vem escolhido nas viagens, nos abastecimentos e nas trocas. Você pode trocar.
          </p>
        </FormDialog>
      )}
    </>
  );
}

function VehicleFields({ vehicle, children }: { vehicle?: Vehicle; children?: React.ReactNode }) {
  const [fuel, setFuel] = useState<Fuel>(vehicle?.fuel ?? 'FLEX');
  const { one } = FUELS[fuel];
  const number = {
    inputMode: 'decimal',
    autoComplete: 'off',
    required: false,
    maxLength: 10,
  } as const;
  return (
    <>
      <Field
        label="Nome"
        name="name"
        autoComplete="off"
        autoFocus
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
      {children}
      <SelectField
        label="Combustível"
        name="fuel"
        options={Object.fromEntries(Object.entries(FUELS).map(([key, { name }]) => [key, name]))}
        value={fuel}
        onChange={(event) => setFuel(event.target.value as Fuel)}
      />
      <Field
        label={`Quantos km faz por ${one}, se souber`}
        name="consumption"
        defaultValue={vehicle?.consumption ? formatQuantity(vehicle.consumption) : ''}
        hint="Um valor aproximado serve. Depois de três abastecimentos, o sistema calcula o real."
        {...number}
      />
      <Field
        label={`Preço do ${one} em reais, se souber`}
        name="fuelPrice"
        defaultValue={vehicle?.fuelPrice ? formatQuantity(vehicle.fuelPrice) : ''}
        hint="Depois, vale o que você pagar nos abastecimentos."
        {...number}
      />
    </>
  );
}
