'use client';

import { Package, ShoppingBasket, Wrench } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AddForm } from '../../../../../components/add-form';
import { type Choice, ChoiceField } from '../../../../../components/choice-field';
import { Dialog } from '../../../../../components/dialog';
import { Field, Form, SelectField, text } from '../../../../../components/form';
import { RegistryActions } from '../../../../../components/registry-actions';
import type { ActionResult } from '../../../../../lib/api-client';
import { parseReais } from '../../../../../lib/money';
import { formatQuantity, parseQuantity, typedAmount } from '../../../../../lib/quote';
import { changeProduct, createProduct, type ProductData } from '../../../../../lib/sales-client';
import type { Contact, Product } from '../../../../../lib/session';
import { UNITS } from '../../../../../lib/stock';
import { useRequestId } from '../../../../../lib/use-request-id';
import { ContactPicker } from '../../financeiro/picker';

type Kind = Product['kind'];

const KINDS: Choice<Kind>[] = [
  { value: 'PRODUCT', label: 'Produto', icon: Package },
  { value: 'SERVICE', label: 'Serviço', icon: Wrench },
  {
    value: 'INGREDIENT',
    label: 'Ingrediente ou material',
    hint: 'Você usa para fazer',
    icon: ShoppingBasket,
  },
];

const UNIT_NAMES = Object.fromEntries(
  Object.entries(UNITS).map(([unit, { name }]) => [unit, name]),
);

const invalid = (message: string): ActionResult => ({ ok: false, message });

/** Lê o formulário e envia; sem números que dê para entender, nem envia. */
export async function sendProduct(
  data: FormData,
  send: (product: ProductData) => Promise<ActionResult>,
): Promise<ActionResult> {
  const typedPrice = text(data, 'price').trim();
  const price = typedPrice ? parseReais(typedPrice) : null;
  if (typedPrice && price === null) {
    return invalid('Informe o preço em reais, como 1.234,56, ou deixe em branco.');
  }
  const typedMin = text(data, 'minStock').trim();
  const minStock = typedMin ? parseQuantity(typedMin) : null;
  if (typedMin && minStock === null) {
    return invalid('Informe a quantidade do aviso, como 2 ou 1,5, ou deixe em branco.');
  }
  return send({
    kind: text(data, 'kind') as Kind,
    name: text(data, 'name'),
    price,
    unit: (text(data, 'unit') || 'UNIT') as Product['unit'],
    minStock,
    ...(data.has('contactId') && { supplierId: text(data, 'contactId') || null }),
  });
}

interface SupplierOptions {
  companyId: string;
  /** Fornecedores para escolher: só os ativos. */
  contacts: Contact[];
}

export function AddProduct({ companyId, contacts }: SupplierOptions) {
  const withRequestId = useRequestId();
  return (
    <AddForm
      label="Adicionar"
      submit={(data) =>
        withRequestId((id) =>
          sendProduct(data, (product) => createProduct(companyId, { id, ...product })),
        )
      }
    >
      <ProductFields
        kinds={['PRODUCT', 'SERVICE', 'INGREDIENT']}
        suppliers={{ companyId, contacts }}
      />
    </AddForm>
  );
}

interface NewProductDialogProps extends Omit<ProductFieldsProps, 'suppliers'> {
  companyId: string;
  title: string;
  onCreate: (product: Product) => void;
  onClose: () => void;
}

/** Cadastra sem sair do formulário em que a pessoa está. */
export function NewProductDialog({
  companyId,
  title,
  onCreate,
  onClose,
  ...fields
}: NewProductDialogProps) {
  const router = useRouter();
  const withRequestId = useRequestId();
  return (
    <Dialog title={title} onClose={onClose}>
      <Form
        submitLabel="Cadastrar"
        submit={(data) =>
          withRequestId((id) =>
            sendProduct(data, async (data) => {
              const result = await createProduct(companyId, { id, ...data });
              if (result.ok) {
                const name = data.name.trim();
                onCreate({
                  ...data,
                  id,
                  name,
                  recipe: null,
                  stock: null,
                  onOrder: '0',
                  supplier: null,
                  archived: false,
                });
              }
              return result;
            }),
          )
        }
        onSuccess={() => {
          onClose();
          router.refresh();
        }}
      >
        <ProductFields {...fields} />
      </Form>
    </Dialog>
  );
}

export function ProductActions({
  companyId,
  contacts,
  product,
}: SupplierOptions & { product: Product }) {
  const { price, minStock } = product;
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
        kinds={['PRODUCT', 'SERVICE', 'INGREDIENT']}
        suppliers={{ companyId, contacts }}
        initial={{
          ...product,
          price: price === null ? '' : typedAmount(price),
          minStock: minStock === null ? '' : formatQuantity(minStock),
        }}
      />
    </RegistryActions>
  );
}

interface ProductFieldsProps {
  /** O que pode ser escolhido. Com um só, a pergunta não aparece. */
  kinds: [Kind, ...Kind[]];
  /** Sem eles, o fornecedor não é perguntado. */
  suppliers?: SupplierOptions;
  /** Números como a pessoa digita. */
  initial?: Partial<
    Pick<Product, 'kind' | 'unit' | 'supplier'> & Record<'name' | 'price' | 'minStock', string>
  >;
}

export function ProductFields({ kinds, suppliers, initial = {} }: ProductFieldsProps) {
  const [kind, setKind] = useState(initial.kind ?? kinds[0]);
  const [unit, setUnit] = useState(initial.unit ?? 'UNIT');
  return (
    <>
      {kinds.length > 1 ? (
        <ChoiceField
          label="O que é?"
          name="kind"
          choices={KINDS.filter(({ value }) => kinds.includes(value))}
          value={kind}
          onChange={setKind}
        />
      ) : (
        <input type="hidden" name="kind" value={kind} />
      )}
      <Field
        label="Nome"
        name="name"
        autoComplete="off"
        autoFocus
        maxLength={140}
        defaultValue={initial.name}
        {...(kind !== 'INGREDIENT' && { hint: 'Como aparece no orçamento para o cliente.' })}
      />
      {kind !== 'SERVICE' && (
        <SelectField
          label={kind === 'PRODUCT' ? 'Vendido por' : 'Medido em'}
          name="unit"
          options={UNIT_NAMES}
          value={unit}
          onChange={(event) => setUnit(event.target.value as Product['unit'])}
          hint="Não muda depois que tiver estoque ou receita."
        />
      )}
      {kind !== 'INGREDIENT' && (
        <Field
          label={
            kind === 'PRODUCT' && unit !== 'UNIT'
              ? `Preço em reais por ${UNITS[unit].measures[0].label}, se tiver`
              : 'Preço em reais, se tiver'
          }
          name="price"
          inputMode="decimal"
          autoComplete="off"
          required={false}
          maxLength={24}
          defaultValue={initial.price}
          hint="Deixe em branco se o preço muda a cada venda."
        />
      )}
      {kind !== 'SERVICE' && (
        <Field
          label={`Avisar quando o estoque chegar a (${UNITS[unit].measures[0].label}), se quiser`}
          name="minStock"
          inputMode="decimal"
          autoComplete="off"
          required={false}
          maxLength={10}
          defaultValue={initial.minStock}
        />
      )}
      {kind !== 'SERVICE' && suppliers && (
        <ContactPicker {...suppliers} kind="EXPENSE" current={initial.supplier ?? null} />
      )}
    </>
  );
}
