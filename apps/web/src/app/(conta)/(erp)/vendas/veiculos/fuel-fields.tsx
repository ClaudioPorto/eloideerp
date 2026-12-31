'use client';

import { useState } from 'react';
import { Checkbox } from '../../../../../components/checkbox';
import { Field, SelectField, text } from '../../../../../components/form';
import { formatQuantity, parseQuantity } from '../../../../../lib/quote';
import type { FuelData } from '../../../../../lib/sales-client';
import type { Fuel, Product, VehicleFuel } from '../../../../../lib/session';
import { formatUnitCost, FUELS } from '../../../../../lib/vehicles';

/** O flex sem separar só aparece em quem já o usa: separados, dá para comparar. */
const SEPARATE: Fuel[] = ['GASOLINE', 'ETHANOL', 'GAS', 'DIESEL', 'ELECTRIC'];

/** Lê os combustíveis, com o mais usado em primeiro. Em texto, o que a pessoa precisa corrigir. */
export function readFuels(data: FormData): FuelData[] | string {
  const chosen = data.getAll('fuel') as Fuel[];
  if (chosen.length === 0) return 'Escolha pelo menos um combustível.';
  const main = text(data, 'mainFuel');
  const fuels: FuelData[] = [];
  for (const fuel of chosen.toSorted((a, b) => Number(b === main) - Number(a === main))) {
    const { name, one } = FUELS[fuel];
    const consumption = optional(data, `consumption-${fuel}`);
    const fuelPrice = optional(data, `price-${fuel}`);
    if (consumption === undefined) {
      return `${name}: informe os km por ${one}, como 12 ou 12,5, ou deixe em branco.`;
    }
    if (fuelPrice === undefined) {
      return `${name}: informe o preço, como 6,19, ou deixe em branco.`;
    }
    fuels.push({ fuel, consumption, fuelPrice, productId: text(data, `product-${fuel}`) || null });
  }
  return fuels;
}

/** `undefined` quando não dá para entender. Em branco é `null`. */
function optional(data: FormData, name: string): string | null | undefined {
  const typed = text(data, name).trim();
  return typed ? (parseQuantity(typed) ?? undefined) : null;
}

interface FuelFieldsProps {
  /** Os do veículo que está sendo editado. */
  fuels?: VehicleFuel[] | undefined;
  /** Itens ativos do cadastro. */
  products: Product[];
}

/** Escolhe um ou mais combustíveis e informa o consumo e o preço de cada um. */
export function FuelFields({ fuels, products }: FuelFieldsProps) {
  const [chosen, setChosen] = useState<Fuel[]>(fuels?.map(({ fuel }) => fuel) ?? ['GASOLINE']);
  return (
    <>
      <FuelChoice fuels={fuels} chosen={chosen} onChange={setChosen} />
      {chosen.map((fuel) => (
        <OneFuel
          key={fuel}
          fuel={fuel}
          current={fuels?.find((item) => item.fuel === fuel)}
          products={products}
        />
      ))}
    </>
  );
}

interface FuelChoiceProps {
  /** Os que o veículo já tem. */
  fuels?: VehicleFuel[] | undefined;
  chosen: Fuel[];
  onChange: (chosen: Fuel[]) => void;
}

/** Quais combustíveis o veículo usa e qual é o principal. */
export function FuelChoice({ fuels, chosen, onChange }: FuelChoiceProps) {
  const options = Object.keys(FUELS) as Fuel[];
  const shown = options.filter(
    (fuel) => SEPARATE.includes(fuel) || fuels?.some((item) => item.fuel === fuel),
  );
  const toggle = (fuel: Fuel, checked: boolean) =>
    onChange(checked ? [...chosen, fuel] : chosen.filter((item) => item !== fuel));
  return (
    <>
      <fieldset className="flex min-w-0 flex-col">
        <legend className="mb-1 font-medium">O que ele usa?</legend>
        <p className="text-sm">Marque todos. Em um carro flex, a gasolina e o etanol.</p>
        <div className="grid grid-cols-2 gap-x-3">
          {shown.map((fuel) => (
            <Checkbox
              key={fuel}
              checked={chosen.includes(fuel)}
              onChange={(checked) => toggle(fuel, checked)}
            >
              {FUELS[fuel].name}
            </Checkbox>
          ))}
        </div>
      </fieldset>
      {chosen.length > 1 && (
        <SelectField
          label="Qual você mais usa?"
          name="mainFuel"
          options={Object.fromEntries(chosen.map((fuel) => [fuel, FUELS[fuel].name]))}
          defaultValue={chosen[0]}
          hint="O custo de cada km é calculado com ele. Os outros aparecem na comparação."
        />
      )}
    </>
  );
}

interface OneFuelProps {
  fuel: Fuel;
  current: VehicleFuel | undefined;
  products: Product[];
  /** Exige o consumo e o preço. */
  required?: boolean;
}

export function OneFuel({ fuel, current, products, required = false }: OneFuelProps) {
  const { name, one, unit } = FUELS[fuel];
  const linked = current?.product;
  const [productId, setProductId] = useState(linked?.id ?? '');
  // Só o que tem custo na mesma medida diz o preço de um litro.
  const options = [
    ...(linked ? [linked] : []),
    ...products.filter((product) => product.unit === unit && product.costing.unit !== null),
  ].map(({ id, name }) => {
    const cost = products.find((product) => product.id === id)?.costing.unit;
    return [id, cost ? `Do cadastro: ${name}, ${formatUnitCost(cost)}` : `Do cadastro: ${name}`];
  });
  const number = {
    inputMode: 'decimal',
    autoComplete: 'off',
    required,
    maxLength: 10,
  } as const;
  const ifKnown = required ? '' : ', se souber';
  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-xl border border-areia p-4">
      <legend className="px-1 font-medium">{name}</legend>
      <input type="hidden" name="fuel" value={fuel} />
      <Field
        label={`Quantos km faz por ${one}${ifKnown}`}
        name={`consumption-${fuel}`}
        defaultValue={current?.consumption ? formatQuantity(current.consumption) : ''}
        hint="Um valor aproximado serve. Depois de três abastecimentos seguidos, o sistema calcula o real."
        {...number}
      />
      {options.length > 0 && (
        <SelectField
          label="De onde vem o preço?"
          name={`product-${fuel}`}
          required={false}
          options={{ '': 'Informo aqui', ...Object.fromEntries(options) }}
          value={productId}
          onChange={(event) => setProductId(event.target.value)}
          {...(productId && { hint: 'Quando o custo mudar no cadastro, muda aqui também.' })}
        />
      )}
      {!productId && (
        <Field
          label={`Preço do ${one} em reais${ifKnown}`}
          name={`price-${fuel}`}
          defaultValue={current?.fuelPrice ? formatQuantity(current.fuelPrice) : ''}
          hint="Depois, vale o que você pagar nos abastecimentos."
          {...number}
        />
      )}
    </fieldset>
  );
}
