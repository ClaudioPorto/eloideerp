'use client';

import { Star } from 'lucide-react';
import { useState } from 'react';
import { AddForm } from '../../../../../components/add-form';
import { Field, text } from '../../../../../components/form';
import { FormDialog } from '../../../../../components/form-dialog';
import { RegistryActions } from '../../../../../components/registry-actions';
import { RowButton } from '../../../../../components/row-button';
import type { ActionResult } from '../../../../../lib/api-client';
import { changeVehicle, createVehicle, type VehicleData } from '../../../../../lib/sales-client';
import type { Product, Vehicle } from '../../../../../lib/session';
import { useRequestId } from '../../../../../lib/use-request-id';
import { formatPlate, parseKm } from '../../../../../lib/vehicles';
import { FuelFields, readFuels } from './fuel-fields';

export const invalid = (message: string): ActionResult => ({ ok: false, message });
export const INVALID_KM = invalid('Informe o km do painel, só com números, como 52300.');

/** Lê o formulário e envia; sem números que dê para entender, nem envia. */
async function sendVehicle(
  data: FormData,
  send: (vehicle: VehicleData) => Promise<ActionResult>,
): Promise<ActionResult> {
  const fuels = readFuels(data);
  if (typeof fuels === 'string') return invalid(fuels);
  return send({
    name: text(data, 'name'),
    plate: text(data, 'plate').trim() || null,
    fuels,
  });
}

export function AddVehicle({ companyId, products }: { companyId: string; products: Product[] }) {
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
      <VehicleFields products={products}>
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

export function VehicleActions({
  companyId,
  vehicle,
  products,
}: VehicleProps & { products: Product[] }) {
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
        <VehicleFields vehicle={vehicle} products={products} />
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

interface VehicleFieldsProps {
  vehicle?: Vehicle;
  products: Product[];
  children?: React.ReactNode;
}

function VehicleFields({ vehicle, products, children }: VehicleFieldsProps) {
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
      <FuelFields fuels={vehicle?.fuels} products={products} />
    </>
  );
}
