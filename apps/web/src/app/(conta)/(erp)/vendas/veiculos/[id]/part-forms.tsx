'use client';

import { useState } from 'react';
import { AddForm } from '../../../../../../components/add-form';
import { Field, SelectField, text } from '../../../../../../components/form';
import { InlineForm } from '../../../../../../components/inline-form';
import type { ActionResult } from '../../../../../../lib/api-client';
import { parseReais } from '../../../../../../lib/money';
import { formatQuantity, parseQuantity, typedAmount } from '../../../../../../lib/quote';
import { addPart, cancelLog, changePart, type PartData } from '../../../../../../lib/sales-client';
import type { Product, Vehicle, VehicleLog, VehiclePart } from '../../../../../../lib/session';
import { UNITS } from '../../../../../../lib/units';
import { useRequestId } from '../../../../../../lib/use-request-id';
import { formatKm, formatUnitCost, parseKm } from '../../../../../../lib/vehicles';
import { invalid } from '../vehicle-forms';

interface PartProps {
  companyId: string;
  vehicle: Vehicle;
  /** Itens ativos do cadastro, que podem dizer o custo. */
  products: Product[];
}

/** Lê o formulário e envia; sem números que dê para entender, nem envia. */
async function sendPart(
  data: FormData,
  send: (part: PartData) => Promise<ActionResult>,
): Promise<ActionResult> {
  const quantity = parseQuantity(text(data, 'quantity'));
  if (quantity === null) return invalid('Informe quantos o veículo usa, como 1 ou 4.');
  // O campo some quando o custo é o do cadastro.
  const unitCost = parseReais(text(data, 'unitCost'));
  if (data.has('unitCost') && unitCost === null)
    return invalid('Informe quanto custa cada um em reais, como 400,00.');
  const lifespanKm = parseKm(text(data, 'lifespanKm'));
  if (lifespanKm === null) return invalid('Informe quantos km dura, como 10000.');
  const typed = text(data, 'installedAtKm').trim();
  const installedAtKm = typed ? parseKm(typed) : undefined;
  if (installedAtKm === null) {
    return invalid('Informe com quantos km foi a última troca, só com números.');
  }
  return send({
    name: text(data, 'name'),
    productId: text(data, 'productId') || null,
    quantity,
    ...(unitCost !== null && { unitCost }),
    lifespanKm,
    ...(installedAtKm !== undefined && { installedAtKm }),
  });
}

export function AddPart({ companyId, vehicle, products }: PartProps) {
  const withRequestId = useRequestId();
  return (
    <AddForm
      label="Adicionar item"
      submit={(data) =>
        withRequestId((id) =>
          sendPart(data, (part) => addPart(companyId, vehicle.id, { id, ...part })),
        )
      }
    >
      <PartFields vehicle={vehicle} products={products} />
    </AddForm>
  );
}

export function PartActions({
  companyId,
  vehicle,
  products,
  part,
}: PartProps & { part: VehiclePart }) {
  return (
    <div className="flex gap-2">
      <InlineForm
        label="Editar"
        item={part.name}
        look="edit"
        submitLabel="Salvar"
        submit={(data) =>
          sendPart(data, (change) => changePart(companyId, vehicle.id, part.id, change))
        }
      >
        <PartFields vehicle={vehicle} products={products} part={part} />
      </InlineForm>
      <InlineForm
        label="Tirar"
        item={part.name}
        look="cancel"
        submitLabel="Confirmar"
        submit={() => changePart(companyId, vehicle.id, part.id, { archived: true })}
      >
        <p>Sai do custo por km e dos avisos. As trocas já registradas continuam no histórico.</p>
      </InlineForm>
    </div>
  );
}

function PartFields({
  vehicle,
  products,
  part,
}: Omit<PartProps, 'companyId'> & { part?: VehiclePart }) {
  const [productId, setProductId] = useState(part?.product?.id ?? '');
  const inRegistry = products.find(({ id }) => id === productId);
  const product = inRegistry ?? part?.product;
  const isCurrent = productId !== '' && productId === part?.product?.id;
  const cost =
    inRegistry?.costing.unit ?? (isCurrent && part.isCostFromProduct ? part.unitCost : null);
  const unit = productId && product && product.unit !== 'UNIT' ? UNITS[product.unit] : null;
  const options = Object.fromEntries(
    [...(part?.product ? [part.product] : []), ...products].map(({ id, name }) => [id, name]),
  );
  return (
    <>
      <Field
        label="O que é?"
        name="name"
        autoComplete="off"
        autoFocus
        maxLength={60}
        defaultValue={part?.name}
        hint="Troca de óleo, pneus, correia, pastilhas de freio."
      />
      {Object.keys(options).length > 0 && (
        <SelectField
          label="Usar o custo do cadastro, se quiser"
          name="productId"
          required={false}
          options={{ '': 'Não, informo o valor aqui', ...options }}
          value={productId}
          onChange={(event) => setProductId(event.target.value)}
          hint={
            cost === null
              ? 'Escolha o produto ou serviço. Se ele tem estoque, a troca tira de lá.'
              : `Custa ${formatUnitCost(cost)} no cadastro. Quando mudar lá, muda aqui também.`
          }
        />
      )}
      <Field
        label={unit ? `Quanto usa de uma vez (${unit.label})?` : 'Quantos usa ao mesmo tempo?'}
        name="quantity"
        inputMode="decimal"
        autoComplete="off"
        maxLength={10}
        defaultValue={part ? formatQuantity(part.quantity) : '1'}
        hint="Um carro usa 4 pneus. Uma troca de óleo é 1."
      />
      {cost === null && (
        <Field
          label={unit ? `Quanto custa cada ${unit.one} (R$)` : 'Quanto custa cada um (R$)'}
          name="unitCost"
          autoComplete="off"
          maxLength={24}
          defaultValue={part ? typedAmount(part.unitCost) : ''}
        />
      )}
      <Field
        label="Dura quantos km?"
        name="lifespanKm"
        inputMode="numeric"
        autoComplete="off"
        maxLength={9}
        defaultValue={part?.lifespanKm}
        hint="O custo de cada km é o valor dividido por esta duração."
      />
      {!part?.replaced && (
        <Field
          label="Com quantos km foi a última troca, se souber"
          name="installedAtKm"
          inputMode="numeric"
          autoComplete="off"
          required={false}
          maxLength={9}
          defaultValue={part?.installedAtKm}
          hint={`Em branco, conta a partir de agora: ${formatKm(vehicle.odometer)}.`}
        />
      )}
    </>
  );
}

export function CancelLog({
  companyId,
  vehicleId,
  log,
  item,
}: {
  companyId: string;
  vehicleId: string;
  log: VehicleLog;
  item: string;
}) {
  return (
    <InlineForm
      label="Desfazer"
      item={item}
      look="reverse"
      submitLabel="Confirmar"
      submit={() => cancelLog(companyId, vehicleId, log.id)}
    >
      <p>
        Deixa de contar no km e nos custos.
        {log.kind === 'REPLACEMENT' && ' O que saiu do estoque volta.'}
        {log.expense && ' A despesa continua no Financeiro: se também foi engano, estorne-a lá.'}
      </p>
    </InlineForm>
  );
}
