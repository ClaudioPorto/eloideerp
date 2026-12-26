'use client';

import { Fuel as FuelIcon, Gauge, Wrench } from 'lucide-react';
import { useState } from 'react';
import { AddForm } from '../../../../../components/add-form';
import { type Choice, ChoiceField } from '../../../../../components/choice-field';
import { Checkbox } from '../../../../../components/checkbox';
import { Field, SelectField, text } from '../../../../../components/form';
import type { ActionResult } from '../../../../../lib/api-client';
import { formatDate } from '../../../../../lib/dates';
import { parseReais } from '../../../../../lib/money';
import { parseQuantity, typedAmount } from '../../../../../lib/quote';
import { type LogData, recordLog } from '../../../../../lib/sales-client';
import type { Vehicle, VehicleLog, VehiclePart } from '../../../../../lib/session';
import { useRequestId } from '../../../../../lib/use-request-id';
import { formatKm, FUELS, parseKm } from '../../../../../lib/vehicles';
import { INVALID_AMOUNT } from '../../financeiro/options';
import {
  PurchaseFields,
  type PurchaseOptions,
  readPurchase,
} from '../../financeiro/purchase-fields';
import { invalid, INVALID_KM } from './vehicle-forms';

type Kind = VehicleLog['kind'];

const KINDS: Record<Kind, Choice<Kind>> = {
  REFUEL: { value: 'REFUEL', label: 'Abastecimento', icon: FuelIcon },
  REPLACEMENT: { value: 'REPLACEMENT', label: 'Troca', hint: 'Óleo, pneu e outros', icon: Wrench },
  READING: { value: 'READING', label: 'Só o km', hint: 'Também sem cliente', icon: Gauge },
};

interface RecordLogProps extends PurchaseOptions {
  companyId: string;
  /** Os ativos. O primeiro já vem escolhido. */
  vehicles: [Vehicle, ...Vehicle[]];
  today: string;
}

/** Tudo o que se anota pelo km do painel, em um formulário só. */
export function RecordLog({ companyId, vehicles, today, ...purchase }: RecordLogProps) {
  const withRequestId = useRequestId();
  const [vehicleId, setVehicleId] = useState(vehicles[0].id);
  const vehicle = vehicles.find(({ id }) => id === vehicleId) ?? vehicles[0];
  const [chosen, setKind] = useState<Kind>('REFUEL');
  // Sem nada cadastrado que se gaste, não há o que trocar.
  const kinds: Kind[] =
    vehicle.parts.length > 0 ? ['REFUEL', 'REPLACEMENT', 'READING'] : ['REFUEL', 'READING'];
  const kind = kinds.includes(chosen) ? chosen : 'REFUEL';
  const [pays, setPays] = useState(true);
  const spends = kind !== 'READING' && pays;
  const { many } = FUELS[vehicle.fuel];

  async function submit(data: FormData): Promise<ActionResult> {
    const odometer = parseKm(text(data, 'odometer'));
    if (odometer === null) return INVALID_KM;
    const common = { odometer, date: text(data, 'competenceDate') };
    let log: LogData = { ...common, kind: 'READING' };
    if (kind === 'REFUEL') {
      const liters = parseQuantity(text(data, 'liters'));
      const amount = parseReais(text(data, 'amount'));
      if (liters === null) return invalid(`Informe quantos ${many}, como 40 ou 40,5.`);
      if (amount === null) return INVALID_AMOUNT;
      log = { ...common, kind, liters, amount };
    }
    if (kind === 'REPLACEMENT') {
      const unitCost = parseReais(text(data, 'unitCost'));
      if (unitCost === null) return invalid('Informe quanto custou cada um, em reais.');
      log = { ...common, kind, partId: text(data, 'partId'), unitCost };
    }
    const amount = spends ? parseReais(text(data, 'amount')) : null;
    if (spends && amount === null) return INVALID_AMOUNT;
    const result = await withRequestId((id) =>
      recordLog(companyId, vehicle.id, {
        ...log,
        id,
        ...(amount !== null && { expense: { id, amount, ...readPurchase(data) } }),
      }),
    );
    if (result.ok) {
      setKind('REFUEL');
      setPays(true);
    }
    return result;
  }

  return (
    <AddForm label="Registrar abastecimento, troca ou km" submit={submit}>
      {vehicles.length > 1 && (
        <SelectField
          label="Veículo"
          name="vehicleId"
          options={Object.fromEntries(vehicles.map(({ id, name }) => [id, name]))}
          value={vehicle.id}
          onChange={(event) => setVehicleId(event.target.value)}
        />
      )}
      <ChoiceField
        label="O que você vai registrar?"
        name="kind"
        choices={kinds.map((kind) => KINDS[kind])}
        value={kind}
        onChange={setKind}
      />
      <Field
        label="Km do painel"
        name="odometer"
        inputMode="numeric"
        autoComplete="off"
        maxLength={9}
        hint={`O último foi ${formatKm(vehicle.lastReading.odometer)}, em ${formatDate(vehicle.lastReading.date)}.`}
      />
      {kind === 'REFUEL' && (
        <>
          <Field
            label={`Quantos ${many}?`}
            name="liters"
            inputMode="decimal"
            autoComplete="off"
            maxLength={10}
            hint="Se puder, encha o tanque: assim o consumo sai mais certo."
          />
          <Field label="Valor pago (R$)" name="amount" autoComplete="off" maxLength={24} />
        </>
      )}
      {kind === 'REPLACEMENT' && <PartFields key={vehicle.id} parts={vehicle.parts} />}
      {kind !== 'READING' && (
        <Checkbox checked={pays} onChange={setPays}>
          Registrar o valor no Financeiro
        </Checkbox>
      )}
      {kind === 'REPLACEMENT' && pays && (
        <Field
          label="Valor total pago (R$)"
          name="amount"
          autoComplete="off"
          maxLength={24}
          hint="Com a mão de obra, se teve. Se as peças já foram pagas na compra, desmarque acima."
        />
      )}
      {spends ? (
        <PurchaseFields companyId={companyId} today={today} {...purchase} />
      ) : (
        <Field
          label="Data"
          name="competenceDate"
          type="date"
          autoComplete="off"
          defaultValue={today}
          max={today}
        />
      )}
    </AddForm>
  );
}

function PartFields({ parts }: { parts: VehiclePart[] }) {
  // O que está mais perto da hora vem escolhido.
  const next = parts.reduce((a, b) => (b.remainingKm < a.remainingKm ? b : a));
  const [partId, setPartId] = useState(next.id);
  const part = parts.find(({ id }) => id === partId) ?? next;
  return (
    <>
      <SelectField
        label="O que foi trocado?"
        name="partId"
        options={Object.fromEntries(parts.map(({ id, name }) => [id, name]))}
        value={part.id}
        onChange={(event) => setPartId(event.target.value)}
        {...(part.product && { hint: `Sai do estoque de ${part.product.name}.` })}
      />
      <Field
        // Cada item tem o seu valor.
        key={part.id}
        label="Quanto custou cada um (R$)"
        name="unitCost"
        autoComplete="off"
        maxLength={24}
        defaultValue={typedAmount(part.unitCost)}
        hint="O custo por km passa a usar este valor."
      />
    </>
  );
}
