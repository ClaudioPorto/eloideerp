'use client';

import { Field, text } from '../../../../../../components/form';
import { InlineForm } from '../../../../../../components/inline-form';
import { AddForm } from '../../../../../../components/add-form';
import type { ActionResult } from '../../../../../../lib/api-client';
import { parseReais } from '../../../../../../lib/money';
import { typedAmount } from '../../../../../../lib/quote';
import { changeVehicle } from '../../../../../../lib/sales-client';
import type { Vehicle, YearlyCosts } from '../../../../../../lib/session';
import { parseKm } from '../../../../../../lib/vehicles';
import { invalid } from '../vehicle-forms';

interface FixedCostsProps {
  companyId: string;
  vehicle: Vehicle;
}

const AMOUNTS = {
  insurance: { label: 'Seguro, por ano (R$)' },
  vehicleTax: { label: 'IPVA, por ano (R$)' },
  licensing: { label: 'Licenciamento, por ano (R$)' },
  otherYearly: {
    label: 'Outros, por ano (R$)',
    hint: 'O que você paga mesmo com o veículo parado: garagem, rastreador, taxas.',
  },
  purchasePrice: { label: 'Quanto pagou no veículo (R$)' },
  resalePrice: { label: 'Por quanto espera vender (R$)' },
} as const;

type Amount = keyof typeof AMOUNTS;
const YEARLY: Amount[] = ['insurance', 'vehicleTax', 'licensing', 'otherYearly'];
const DEPRECIATION: Amount[] = ['purchasePrice', 'resalePrice'];

/** Lê o formulário e envia; sem números que dê para entender, nem envia. */
async function sendCosts(data: FormData, { companyId, vehicle }: FixedCostsProps) {
  const amounts: Partial<Record<Amount, string | null>> = {};
  for (const name of [...YEARLY, ...DEPRECIATION]) {
    const typed = text(data, name).trim();
    const amount = typed ? parseReais(typed) : null;
    if (typed && amount === null) {
      const label = AMOUNTS[name].label.replace(' (R$)', '');
      return invalid(`Confira “${label}”: informe em reais, como 1.200,00, ou deixe em branco.`);
    }
    amounts[name] = amount;
  }
  const years = text(data, 'yearsOfUse').trim();
  if (!/^\d{0,2}$/.test(years)) return invalid('Informe os anos só com números, como 5.');
  const yearlyKm = parseKm(text(data, 'yearlyKm'));
  if (!yearlyKm) return invalid('Informe quantos km roda por ano, como 20000.');
  const fixedCosts = {
    ...(amounts as Record<Amount, string | null>),
    yearsOfUse: years ? Number(years) : null,
    yearlyKm,
  } satisfies YearlyCosts;
  return changeVehicle(companyId, vehicle.id, { fixedCosts });
}

/** Informa, muda ou tira o que o veículo custa por ano. */
export function FixedCostsActions(props: FixedCostsProps) {
  const { companyId, vehicle } = props;
  const submit = (data: FormData): Promise<ActionResult> => sendCosts(data, props);
  if (!vehicle.fixedCosts) {
    return (
      <AddForm label="Informar custos do ano" submit={submit}>
        <CostFields costs={null} />
      </AddForm>
    );
  }
  return (
    <div className="flex gap-2">
      <InlineForm
        label="Editar"
        item="custos do ano"
        look="edit"
        submitLabel="Salvar"
        submit={submit}
      >
        <CostFields costs={vehicle.fixedCosts} />
      </InlineForm>
      <InlineForm
        label="Tirar"
        item="custos do ano"
        look="cancel"
        submitLabel="Confirmar"
        submit={() => changeVehicle(companyId, vehicle.id, { fixedCosts: null })}
      >
        <p>Saem do custo por km. O que já foi vendido não muda.</p>
      </InlineForm>
    </div>
  );
}

function CostFields({ costs }: { costs: YearlyCosts | null }) {
  const amount = (name: Amount, autoFocus = false) => (
    <Field
      key={name}
      name={name}
      autoComplete="off"
      required={false}
      maxLength={24}
      autoFocus={autoFocus}
      defaultValue={costs?.[name] ? typedAmount(costs[name]) : ''}
      {...AMOUNTS[name]}
    />
  );
  return (
    <>
      <p className="text-sm">Preencha o que tiver e deixe o resto em branco.</p>
      {YEARLY.map((name, index) => amount(name, index === 0))}
      <p className="text-sm">
        O veículo perde valor com o tempo. Para contar essa perda, preencha os três campos a seguir.
      </p>
      {DEPRECIATION.map((name) => amount(name))}
      <Field
        label="Daqui a quantos anos, contando da compra"
        name="yearsOfUse"
        inputMode="numeric"
        autoComplete="off"
        required={false}
        maxLength={2}
        defaultValue={costs?.yearsOfUse ?? ''}
      />
      <Field
        label="Quantos km roda por ano, mais ou menos"
        name="yearlyKm"
        inputMode="numeric"
        autoComplete="off"
        maxLength={9}
        defaultValue={costs?.yearlyKm}
        hint="Com três meses de km anotados, o sistema passa a usar o que você roda de verdade."
      />
    </>
  );
}
