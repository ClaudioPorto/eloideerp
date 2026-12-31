'use client';

import { CalendarDays, CalendarRange } from 'lucide-react';
import { useState } from 'react';
import { AddForm } from '../../../../components/add-form';
import { ChoiceField } from '../../../../components/choice-field';
import { Field, text } from '../../../../components/form';
import { InlineForm } from '../../../../components/inline-form';
import type { ActionResult } from '../../../../lib/api-client';
import { changePlan, changeTrialDays, createPlan } from '../../../../lib/billing-client';
import { parseReais } from '../../../../lib/money';
import { typedAmount } from '../../../../lib/quote';
import type { BillingInterval, Plan } from '../../../../lib/session';
import { useRequestId } from '../../../../lib/use-request-id';
import { readResources, ResourceFields } from '../resource-fields';

const INVALID_PRICE: ActionResult = {
  ok: false,
  message: 'Informe o preço em reais, como 49,90.',
};

function PlanFields({ plan }: { plan?: Plan }) {
  return (
    <>
      <Field label="Nome" name="name" maxLength={60} defaultValue={plan?.name} />
      <Field
        label="Preço (R$)"
        name="price"
        inputMode="decimal"
        defaultValue={plan && typedAmount(plan.price)}
        hint={plan && 'O preço novo vale para quem assinar agora. Quem já assina paga o mesmo.'}
      />
    </>
  );
}

export function AddPlan() {
  const withRequestId = useRequestId();
  const [interval, setInterval] = useState<BillingInterval>('MONTH');
  return (
    <AddForm
      label="Novo plano"
      submit={async (data) => {
        const price = parseReais(text(data, 'price'));
        if (price === null) return INVALID_PRICE;
        return withRequestId((id) =>
          createPlan({
            id,
            name: text(data, 'name'),
            price,
            interval,
            capabilities: readResources(data),
          }),
        );
      }}
    >
      <PlanFields />
      <ChoiceField
        label="Cobrança"
        name="interval"
        value={interval}
        onChange={setInterval}
        choices={[
          { value: 'MONTH', label: 'Mensal', icon: CalendarDays },
          { value: 'YEAR', label: 'Anual', hint: 'À vista', icon: CalendarRange },
        ]}
      />
      <ResourceFields initial={['FINANCIAL', 'FISCAL']} />
      <p className="text-sm">A cobrança e os recursos não mudam depois.</p>
    </AddForm>
  );
}

export function PlanActions({ plan }: { plan: Plan & { archived: boolean } }) {
  const { id, name, archived } = plan;
  return (
    <>
      <InlineForm
        label="Editar"
        item={name}
        look="edit"
        submitLabel="Salvar"
        submit={async (data) => {
          const price = parseReais(text(data, 'price'));
          return price === null
            ? INVALID_PRICE
            : changePlan(id, { name: text(data, 'name'), price });
        }}
      >
        <PlanFields plan={plan} />
      </InlineForm>
      <InlineForm
        label={archived ? 'Voltar a vender' : 'Tirar de venda'}
        item={name}
        look={archived ? 'reverse' : 'stop'}
        submitLabel="Confirmar"
        submit={() => changePlan(id, { archived: !archived })}
      >
        <p>
          {archived
            ? 'Os clientes voltam a encontrar este plano na tela Assinatura.'
            : 'Ninguém mais assina este plano. Quem já assina continua, com o mesmo preço.'}
        </p>
      </InlineForm>
    </>
  );
}

export function TrialForm({ days }: { days: number | null }) {
  return (
    <InlineForm
      label="Mudar"
      item="o teste grátis"
      submitLabel="Salvar"
      submit={(data) => {
        const typed = text(data, 'days');
        return changeTrialDays(typed ? Number(typed) : null);
      }}
    >
      <Field
        label="Dias grátis"
        name="days"
        type="number"
        required={false}
        min={1}
        max={365}
        defaultValue={days ?? ''}
        hint="Vale para os próximos cadastros. Em branco, não tem prazo."
      />
    </InlineForm>
  );
}
