'use client';

import { Package, Wrench } from 'lucide-react';
import { useState } from 'react';
import { AddForm } from '../../../../../components/add-form';
import { type Choice, ChoiceField } from '../../../../../components/choice-field';
import { Field, text } from '../../../../../components/form';
import { RegistryActions } from '../../../../../components/registry-actions';
import type { ActionResult } from '../../../../../lib/api-client';
import { parseReais } from '../../../../../lib/money';
import { typedAmount } from '../../../../../lib/quote';
import { changeProduct, createProduct, type ProductData } from '../../../../../lib/sales-client';
import type { Product } from '../../../../../lib/session';
import { useRequestId } from '../../../../../lib/use-request-id';

const KINDS: Choice<Product['kind']>[] = [
  { value: 'PRODUCT', label: 'Produto', icon: Package },
  { value: 'SERVICE', label: 'Serviço', icon: Wrench },
];

const INVALID_PRICE: ActionResult = {
  ok: false,
  message: 'Informe o preço em reais, como 1.234,56, ou deixe em branco.',
};

/** Lê o formulário e envia; sem um preço que dê para entender, nem envia. */
export async function sendProduct(
  data: FormData,
  send: (product: ProductData) => Promise<ActionResult>,
): Promise<ActionResult> {
  const typed = text(data, 'price').trim();
  const price = typed ? parseReais(typed) : null;
  if (typed && price === null) return INVALID_PRICE;
  return send({ kind: text(data, 'kind') as Product['kind'], name: text(data, 'name'), price });
}

export function AddProduct({ companyId }: { companyId: string }) {
  const withRequestId = useRequestId();
  return (
    <AddForm
      label="Adicionar produto ou serviço"
      submit={(data) =>
        withRequestId((id) =>
          sendProduct(data, (product) => createProduct(companyId, { id, ...product })),
        )
      }
    >
      <ProductFields />
    </AddForm>
  );
}

export function ProductActions({ companyId, product }: { companyId: string; product: Product }) {
  return (
    <RegistryActions
      name={product.name}
      archived={product.archived}
      editLabel="Editar"
      submitLabel="Salvar"
      submit={(data) => sendProduct(data, (change) => changeProduct(companyId, product.id, change))}
      archive={(archived) => changeProduct(companyId, product.id, { archived })}
    >
      <ProductFields
        initial={{ ...product, price: product.price === null ? '' : typedAmount(product.price) }}
      />
    </RegistryActions>
  );
}

interface ProductFieldsProps {
  /** Preço como a pessoa digita. */
  initial?: { kind?: Product['kind']; name: string; price: string };
}

export function ProductFields({ initial }: ProductFieldsProps) {
  const [kind, setKind] = useState(initial?.kind ?? 'PRODUCT');
  return (
    <>
      <ChoiceField label="O que é?" name="kind" choices={KINDS} value={kind} onChange={setKind} />
      <Field
        label="Nome"
        name="name"
        autoComplete="off"
        autoFocus
        maxLength={140}
        defaultValue={initial?.name}
        hint="Como aparece no orçamento para o cliente."
      />
      <Field
        label="Preço em reais, se tiver"
        name="price"
        inputMode="decimal"
        autoComplete="off"
        required={false}
        maxLength={24}
        defaultValue={initial?.price}
        hint="Deixe em branco se o preço muda a cada venda."
      />
    </>
  );
}
