'use client';

import { useState } from 'react';
import { AddForm } from '../../../../../../components/add-form';
import { Checkbox } from '../../../../../../components/checkbox';
import { Field, text } from '../../../../../../components/form';
import { InlineForm } from '../../../../../../components/inline-form';
import type { ActionResult } from '../../../../../../lib/api-client';
import { parseReais } from '../../../../../../lib/money';
import { itemsTotal, orderMeasures, toOrdered, withFreight } from '../../../../../../lib/purchases';
import { typedAmount } from '../../../../../../lib/quote';
import { cancelPurchaseOrder, receivePurchaseOrder } from '../../../../../../lib/sales-client';
import type { Account, Card, Category, PurchaseOrder } from '../../../../../../lib/session';
import { parseMeasured } from '../../../../../../lib/stock';
import { useRequestId } from '../../../../../../lib/use-request-id';
import { INVALID_AMOUNT } from '../../../financeiro/options';
import { PurchaseFields, readPurchase } from '../../../financeiro/purchase-fields';
import { MeasureField } from '../../produtos/measure-field';

interface ReceiveOrderProps {
  companyId: string;
  order: PurchaseOrder;
  /** Só os ativos. */
  accounts: Account[];
  cards: Card[];
  categories: Category[];
  today: string;
}

/** Soma no estoque o que chegou e, se a pessoa quiser, já registra a despesa. */
export function ReceiveOrder({
  companyId,
  order,
  accounts,
  cards,
  categories,
  today,
}: ReceiveOrderProps) {
  const withRequestId = useRequestId();
  const [amounts, setAmounts] = useState(
    order.items.map(({ quantity, unit, package: pack }) => toOrdered(quantity, unit, pack)),
  );
  const expected = itemsTotal(order.items);
  const [pays, setPays] = useState(true);

  async function submit(data: FormData): Promise<ActionResult> {
    const items: { productId: string; quantity: string }[] = [];
    for (const [index, { productId, name, unit, package: pack }] of order.items.entries()) {
      const { quantity: typed, measure } = amounts[index]!;
      const quantity = parseMeasured(typed, orderMeasures(unit, pack), measure);
      if (quantity === null) {
        return { ok: false, message: `${name}: informe quanto chegou. Se não veio, escreva 0.` };
      }
      items.push({ productId, quantity });
    }
    const amount = pays ? parseReais(text(data, 'amount')) : null;
    if (pays && amount === null) return INVALID_AMOUNT;
    return withRequestId((id) => {
      const expense = amount === null ? null : { id, amount, ...readPurchase(data) };
      return receivePurchaseOrder(companyId, order.id, { items, expense });
    });
  }

  return (
    <AddForm label="A compra chegou" submitLabel="Colocar no estoque" submit={submit}>
      <fieldset className="flex min-w-0 flex-col gap-4">
        <legend className="mb-1 font-semibold">Quanto chegou?</legend>
        {order.items.map(({ productId, name, unit, package: pack }, index) => (
          <MeasureField
            key={productId}
            label={name}
            measures={orderMeasures(unit, pack)}
            value={amounts[index]!}
            onChange={(value) =>
              setAmounts(amounts.map((amount, other) => (other === index ? value : amount)))
            }
          />
        ))}
      </fieldset>
      <Checkbox checked={pays} onChange={setPays}>
        Registrar o valor no Financeiro
      </Checkbox>
      {pays && (
        <>
          <Field
            label="Valor da compra (R$)"
            name="amount"
            autoComplete="off"
            maxLength={24}
            {...(expected && {
              defaultValue: typedAmount(withFreight(expected, order.freight)),
              hint: 'É o que o pedido previa, com o frete. Corrija se a nota veio diferente.',
            })}
          />
          <PurchaseFields
            companyId={companyId}
            accounts={accounts}
            cards={cards}
            categories={categories}
            today={today}
          />
        </>
      )}
    </AddForm>
  );
}

export function CancelOrder({ companyId, order }: { companyId: string; order: PurchaseOrder }) {
  return (
    <InlineForm
      label="Cancelar o pedido"
      item={String(order.number)}
      submitLabel="Confirmar"
      submit={() => cancelPurchaseOrder(companyId, order.id)}
    >
      <p>O estoque não muda. Se você já enviou ao fornecedor, avise-o também.</p>
    </InlineForm>
  );
}
