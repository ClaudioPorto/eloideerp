'use client';

import { Field, text } from '../../../components/form';
import type { ActionResult } from '../../../lib/api-client';
import { parseReais } from '../../../lib/money';
import { parseQuantity } from '../../../lib/quote';
import type { Vehicle } from '../../../lib/session';
import { type PartSuggestion, suggestedParts } from '../../../lib/setup';
import { formatKm, parseKm } from '../../../lib/vehicles';
import { useSetupStore } from './setup-store';
import { AddRowButton, Row } from './row-list';
import {
  type FilledRow,
  problem,
  StepForm,
  type StepProps,
  useExtraRows,
  useRows,
} from './step-form';

export function PartsStep({ next, vehicle }: StepProps & { vehicle: Vehicle }) {
  const store = useSetupStore();
  const { saved, saveRows } = useRows();
  const extra = useExtraRows('outro');
  const suggestions = suggestedParts(vehicle).filter(({ name }) => !saved.includes(name));
  const extraKeys = extra.keys.filter((key) => !saved.includes(key));

  async function submit(data: FormData): Promise<ActionResult> {
    const rows: FilledRow[] = [];
    for (const key of [...suggestions.map(({ name }) => name), ...extraKeys]) {
      const row = readPart(data, key, vehicle.odometer);
      if (typeof row === 'string') return problem(row);
      if (row) {
        const send = (id: string) => store.addPart(vehicle.id, { id, ...row });
        rows.push({ key, name: row.name, send });
      }
    }
    if (rows.length === 0 && vehicle.parts.length === 0) {
      return problem('Preencha o preço de pelo menos um item ou toque em “Não sei agora”.');
    }
    return saveRows(rows);
  }

  return (
    <StepForm
      next={next}
      submit={submit}
      {...(vehicle.parts.length === 0 && { skip: 'Não sei agora' })}
    >
      <p>
        Preencha o preço do que souber e deixe o resto em branco. Quantos km cada um dura é só uma
        sugestão: confira no manual do veículo e mude à vontade.
      </p>
      {suggestions.map((part) => (
        <Row key={part.name} title={part.name}>
          <input type="hidden" name={`name-${part.name}`} value={part.name} />
          <PartFields rowKey={part.name} part={part} odometer={vehicle.odometer} />
        </Row>
      ))}
      {extraKeys.map((key, index) => (
        <Row key={key} title={`Outro item ${index + 1}`}>
          <Field
            label="O que é?"
            name={`name-${key}`}
            autoComplete="off"
            required={false}
            maxLength={60}
            hint="Correia, amortecedores, velas."
          />
          <PartFields rowKey={key} odometer={vehicle.odometer} />
        </Row>
      ))}
      <AddRowButton onClick={extra.addRow}>Adicionar outro item</AddRowButton>
    </StepForm>
  );
}

interface PartFieldsProps {
  rowKey: string;
  part?: PartSuggestion;
  odometer: number;
}

function PartFields({ rowKey, part, odometer }: PartFieldsProps) {
  const numeric = { inputMode: 'numeric', autoComplete: 'off', required: false } as const;
  const isMany = Number(part?.quantity) > 1;
  return (
    <div className="grid grid-cols-2 items-end gap-3 *:last:col-span-2">
      <Field
        label={isMany ? 'Quanto custa cada um (R$)' : 'Quanto custa (R$)'}
        name={`cost-${rowKey}`}
        inputMode="decimal"
        autoComplete="off"
        required={false}
        maxLength={24}
      />
      <Field
        label="Dura quantos km"
        name={`lifespan-${rowKey}`}
        maxLength={9}
        defaultValue={part?.lifespanKm}
        {...numeric}
      />
      {part && !isMany ? (
        <input type="hidden" name={`quantity-${rowKey}`} value={part.quantity} />
      ) : (
        <Field
          label="Quantos usa"
          name={`quantity-${rowKey}`}
          maxLength={10}
          defaultValue={part?.quantity ?? '1'}
          {...numeric}
        />
      )}
      <Field
        label="Km da última troca, se souber"
        name={`installed-${rowKey}`}
        maxLength={9}
        hint={`Em branco, conta a partir de ${formatKm(odometer)}.`}
        {...numeric}
      />
    </div>
  );
}

/** `null` se a linha ficou sem preço. Em texto, o que a pessoa precisa corrigir. */
function readPart(data: FormData, key: string, odometer: number) {
  const name = text(data, `name-${key}`).trim();
  const typedCost = text(data, `cost-${key}`).trim();
  if (!typedCost) return name === key || !name ? null : `${name}: informe quanto custa em reais.`;
  if (!name) return 'Diga o que é o item que tem preço e está sem nome.';
  const unitCost = parseReais(typedCost);
  if (unitCost === null) return `${name}: informe quanto custa em reais, como 400,00.`;
  const quantity = parseQuantity(text(data, `quantity-${key}`));
  if (quantity === null) return `${name}: informe quantos o veículo usa, como 1 ou 4.`;
  const lifespanKm = parseKm(text(data, `lifespan-${key}`));
  if (lifespanKm === null) return `${name}: informe quantos km dura, como 10000.`;
  const typedInstalled = text(data, `installed-${key}`).trim();
  const installedAtKm = typedInstalled ? parseKm(typedInstalled) : undefined;
  if (installedAtKm === null) {
    return `${name}: informe com quantos km foi a última troca, só com números.`;
  }
  if (installedAtKm !== undefined && installedAtKm > odometer) {
    return `${name}: o km da última troca não pode passar do km de hoje, que é ${formatKm(odometer)}.`;
  }
  return {
    ...{ name, unitCost, quantity, lifespanKm },
    productId: null,
    ...(installedAtKm !== undefined && { installedAtKm }),
  };
}
