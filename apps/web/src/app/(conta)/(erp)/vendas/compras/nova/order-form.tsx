'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Form, SelectField, text, TextAreaField } from '../../../../../../components/form';
import { cardClass, linkClass, secondaryButtonClass } from '../../../../../../components/ui';
import type { ActionResult } from '../../../../../../lib/api-client';
import { createPurchaseOrder } from '../../../../../../lib/sales-client';
import type { Contact, Product } from '../../../../../../lib/session';
import { isZero, parseMeasured, toMeasured, UNITS } from '../../../../../../lib/stock';
import { useRequestId } from '../../../../../../lib/use-request-id';
import { byId } from '../../../financeiro/options';
import { ContactPicker } from '../../../financeiro/picker';
import { type Measured, MeasureField } from '../../produtos/measure-field';
import { NewProductDialog } from '../../produtos/product-forms';

const MAX_ITEMS = 50;

interface Row extends Measured {
  key: number;
  productId: string;
}

interface OrderFormProps {
  companyId: string;
  /** Só os ativos. */
  contacts: Contact[];
  supplierId: string | undefined;
  /** Só os ativos que se compram. */
  products: Product[];
  initial: { productId: string; quantity: string | null }[];
}

const invalid = (message: string): ActionResult => ({ ok: false, message });

export function OrderForm({ companyId, contacts, supplierId, products, initial }: OrderFormProps) {
  const router = useRouter();
  const withRequestId = useRequestId();
  const nextKey = useRef(initial.length || 1);
  // O que acabou de ser cadastrado aparece antes de a tela ser atualizada.
  const [added, setAdded] = useState<Product[]>([]);
  const all = [...products, ...added.filter(({ id }) => !products.some((item) => item.id === id))];
  const start = (productId: string): Measured => {
    const unit = all.find(({ id }) => id === productId)?.unit ?? 'UNIT';
    return { quantity: '', measure: UNITS[unit].measures[0].label };
  };
  const [rows, setRows] = useState<Row[]>(
    initial.length > 0
      ? initial.map(({ productId, quantity }, key) => ({
          key,
          productId,
          ...start(productId),
          ...(quantity !== null &&
            toMeasured(quantity, all.find(({ id }) => id === productId)?.unit ?? 'UNIT')),
        }))
      : [{ key: 0, productId: '', ...start('') }],
  );
  const [creating, setCreating] = useState<number>();

  const change = (key: number, part: Partial<Row>) =>
    setRows((rows) => rows.map((row) => (row.key === key ? { ...row, ...part } : row)));

  async function submit(data: FormData): Promise<ActionResult> {
    const items: { productId: string; quantity: string }[] = [];
    for (const { productId, quantity: typed, measure } of rows) {
      const product = all.find(({ id }) => id === productId);
      if (!product) return invalid('Escolha o que comprar em cada linha, ou tire a que sobrou.');
      const quantity = parseMeasured(typed, product.unit, measure);
      if (quantity === null || isZero(quantity)) {
        return invalid(`${product.name}: informe a quantidade, como 2 ou 1,5.`);
      }
      items.push({ productId, quantity });
    }
    return withRequestId(async (id) => {
      const result = await createPurchaseOrder(companyId, {
        id,
        contactId: text(data, 'contactId') || null,
        notes: text(data, 'notes'),
        items,
      });
      if (result.ok) router.push(`/vendas/compras/${id}`);
      return result;
    });
  }

  const free = (row: Row, kind: Product['kind']) =>
    byId(
      all.filter(
        ({ id, ...product }) =>
          product.kind === kind &&
          !rows.some((other) => other.key !== row.key && other.productId === id),
      ),
    );
  return (
    <div className={`${cardClass} max-w-3xl`}>
      <Form submitLabel="Salvar pedido" submit={submit} onSuccess={() => router.refresh()}>
        <ContactPicker
          companyId={companyId}
          kind="EXPENSE"
          contacts={contacts}
          initial={supplierId}
        />
        {!supplierId && (
          <p className="text-sm">
            O fornecedor que você escolher vira o principal destes itens, e os próximos pedidos já
            vêm com ele.
          </p>
        )}
        <fieldset className="flex min-w-0 flex-col gap-4">
          <legend className="mb-2 text-lg font-semibold">O que comprar</legend>
          {rows.map((row, index) => (
            <fieldset
              key={row.key}
              className="flex min-w-0 flex-col gap-3 rounded-xl border border-areia p-4"
            >
              <legend className="px-1 text-sm font-medium">Item {index + 1}</legend>
              <SelectField
                label="Produto ou ingrediente"
                name="productId"
                options={{ '': 'Escolha' }}
                groups={{
                  'Ingredientes e materiais': free(row, 'INGREDIENT'),
                  Produtos: free(row, 'PRODUCT'),
                }}
                value={row.productId}
                onChange={({ target }) =>
                  change(row.key, { productId: target.value, ...start(target.value) })
                }
              />
              {row.productId ? (
                <MeasureField
                  label="Quantidade"
                  unit={all.find(({ id }) => id === row.productId)?.unit ?? 'UNIT'}
                  value={row}
                  onChange={({ quantity, measure }) => change(row.key, { quantity, measure })}
                />
              ) : (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setCreating(row.key)}
                  className={`${linkClass} min-h-11 self-start`}
                >
                  Cadastrar um novo
                </button>
              )}
              {rows.length > 1 && (
                <button
                  type="button"
                  aria-label={`Tirar item ${index + 1}`}
                  onClick={() => setRows(rows.filter(({ key }) => key !== row.key))}
                  className="flex min-h-11 items-center gap-2 self-end font-medium text-acao"
                >
                  <Trash2 aria-hidden="true" className="size-5" strokeWidth={1.75} />
                  Tirar
                </button>
              )}
            </fieldset>
          ))}
          {rows.length < MAX_ITEMS && (
            <button
              type="button"
              onClick={() =>
                setRows([...rows, { key: nextKey.current++, productId: '', ...start('') }])
              }
              className={`${secondaryButtonClass} self-start`}
            >
              <Plus aria-hidden="true" className="size-5" />
              Mais um item
            </button>
          )}
        </fieldset>
        <TextAreaField
          label="Observações, se quiser"
          name="notes"
          maxLength={1000}
          required={false}
          hint="Vão junto no pedido. Por exemplo, a marca ou o dia da entrega."
        />
      </Form>
      {creating !== undefined && (
        <NewProductDialog
          title="Novo ingrediente ou material"
          companyId={companyId}
          kinds={['INGREDIENT']}
          onCreate={(product) => {
            setAdded([...added, product]);
            change(creating, {
              productId: product.id,
              quantity: '',
              measure: UNITS[product.unit].measures[0].label,
            });
          }}
          onClose={() => setCreating(undefined)}
        />
      )}
    </div>
  );
}
