'use client';

import { MessageSquareText, Package, Plus, Trash2, Truck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Field, Form, SelectField, text, TextAreaField } from '../../../../../../components/form';
import { Panel } from '../../../../../../components/panel';
import { TotalBox } from '../../../../../../components/summary';
import { linkClass, secondaryButtonClass } from '../../../../../../components/ui';
import type { ActionResult } from '../../../../../../lib/api-client';
import { formatReais, parseReais } from '../../../../../../lib/money';
import { formatUnitPrice, QUALITIES } from '../../../../../../lib/offers';
import {
  bestOffer,
  difference,
  extraPrice,
  formatDelivery,
  formatOrdered,
  isBelowMinimum,
  isUnder,
  isWholePackages,
  itemsTotal,
  itemTotal,
  type Offer,
  offerOf,
  orderMeasures,
  type Terms,
  toBuy,
  toOrdered,
  withFreight,
} from '../../../../../../lib/purchases';
import { typedAmount } from '../../../../../../lib/quote';
import { createPurchaseOrder } from '../../../../../../lib/sales-client';
import type { Contact, Product } from '../../../../../../lib/session';
import { formatStock, isZero, parseMeasured } from '../../../../../../lib/stock';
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
  const find = (productId: string) => all.find(({ id }) => id === productId);
  const [contactId, setContactId] = useState(supplierId ?? '');
  const freightOf = (id: string) =>
    typedAmount(contacts.find((contact) => contact.id === id)?.freight ?? '');
  const [freight, setFreight] = useState(freightOf(contactId));

  /** Linha com a quantidade na embalagem do fornecedor. */
  const start = (product: Product | undefined, quantity: string | null, from: string): Measured => {
    const unit = product?.unit ?? 'UNIT';
    const pack = product && offerOf(product, from)?.package;
    if (quantity !== null) return toOrdered(quantity, unit, pack);
    return { quantity: '', measure: orderMeasures(unit, pack)[0]!.label };
  };
  const [rows, setRows] = useState<Row[]>(
    initial.length > 0
      ? initial.map(({ productId, quantity }, key) => ({
          key,
          productId,
          ...start(find(productId), quantity, contactId),
        }))
      : [{ key: 0, productId: '', ...start(undefined, null, '') }],
  );
  const [creating, setCreating] = useState<number>();

  const change = (key: number, part: Partial<Row>) =>
    setRows((rows) => rows.map((row) => (row.key === key ? { ...row, ...part } : row)));

  /** O que a linha pede, na unidade do estoque e com a embalagem e o preço do fornecedor. */
  const read = ({ productId, quantity: typed, measure }: Row) => {
    const product = find(productId);
    if (!product) return null;
    const offer = offerOf(product, contactId);
    const measures = orderMeasures(product.unit, offer?.package);
    const quantity = parseMeasured(typed, measures, measure);
    const packed = !!offer?.package && measure === measures[0]!.label;
    return {
      product,
      offer,
      quantity: quantity === null || isZero(quantity) ? null : quantity,
      package: packed ? offer.package : null,
      // O preço da caixa não vale para a unidade solta.
      price: offer && packed === !!offer.package ? offer.price : null,
    };
  };

  /** Outro fornecedor vende em outra embalagem: a mesma necessidade é refeita para ele. */
  function changeSupplier(id: string) {
    setRows(
      rows.map((row) => {
        const item = read(row);
        if (!item) return row;
        const { product, quantity } = item;
        const next = quantity && toBuy(quantity, product.unit, offerOf(product, id));
        return { ...row, ...start(product, next, id) };
      }),
    );
    setContactId(id);
    setFreight(freightOf(id));
  }

  async function submit(data: FormData): Promise<ActionResult> {
    const items: Parameters<typeof createPurchaseOrder>[1]['items'] = [];
    for (const row of rows) {
      const item = read(row);
      if (!item) return invalid('Escolha o que comprar em cada linha, ou tire a que sobrou.');
      const { product, quantity, package: pack, price } = item;
      if (quantity === null) {
        return invalid(`${product.name}: informe a quantidade, como 2 ou 1,5.`);
      }
      if (pack && !isWholePackages(quantity, pack)) {
        return invalid(`${product.name}: peça ${pack.name} inteira, sem dividir.`);
      }
      items.push({ productId: product.id, quantity, package: pack, price });
    }
    const typedFreight = freight.trim() ? parseReais(freight) : null;
    if (freight.trim() && typedFreight === null) {
      return invalid('Informe o frete em reais, como 20,00, ou deixe em branco.');
    }
    return withRequestId(async (id) => {
      const result = await createPurchaseOrder(companyId, {
        id,
        contactId: contactId || null,
        notes: text(data, 'notes'),
        freight: typedFreight,
        items,
      });
      if (result.ok) router.push(`/vendas/compras/${id}`);
      return result;
    });
  }

  const free = (row: Row, sold: boolean) =>
    byId(
      all.filter(
        ({ id, ...product }) =>
          product.forSale === sold &&
          !rows.some((other) => other.key !== row.key && other.productId === id),
      ),
    );
  return (
    <>
      <Form
        submitLabel="Salvar pedido"
        submit={submit}
        onSuccess={() => router.refresh()}
        summary={
          <>
            <Field
              label="Frete em reais, se tiver"
              name="freight"
              inputMode="decimal"
              autoComplete="off"
              required={false}
              maxLength={24}
              value={freight}
              onChange={({ target }) => setFreight(target.value)}
            />
            <Summary
              items={rows.map(read)}
              freight={parseReais(freight)}
              minOrder={contacts.find(({ id }) => id === contactId)?.minOrder ?? null}
            />
          </>
        }
      >
        <Panel icon={Truck} title="De quem comprar">
          <ContactPicker
            companyId={companyId}
            kind="EXPENSE"
            contacts={contacts}
            initial={supplierId}
            supplierTerms
            onChange={changeSupplier}
          />
          {!supplierId && (
            <p className="text-sm">
              O fornecedor que você escolher vira o principal destes itens, e os próximos pedidos já
              vêm com ele.
            </p>
          )}
        </Panel>
        <Panel icon={Package} title="O que comprar">
          {rows.map((row, index) => {
            const item = read(row);
            return (
              <fieldset
                key={row.key}
                className="flex min-w-0 flex-col gap-3 rounded-xl border border-areia p-4"
              >
                <legend className="px-1 text-sm font-medium">Item {index + 1}</legend>
                <SelectField
                  label="Produto ou insumo"
                  name="productId"
                  options={{ '': 'Escolha' }}
                  groups={{
                    'O que você só usa': free(row, false),
                    'O que você vende': free(row, true),
                  }}
                  value={row.productId}
                  onChange={({ target }) =>
                    change(row.key, {
                      productId: target.value,
                      ...start(find(target.value), null, contactId),
                    })
                  }
                />
                {item ? (
                  <>
                    <MeasureField
                      label="Quantidade"
                      measures={orderMeasures(item.product.unit, item.offer?.package)}
                      value={row}
                      onChange={({ quantity, measure }) => change(row.key, { quantity, measure })}
                    />
                    <RowNotes {...item} />
                    {item.offer && (
                      <OtherSuppliers
                        product={item.product}
                        offer={item.offer}
                        contacts={contacts}
                      />
                    )}
                  </>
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
            );
          })}
          {rows.length < MAX_ITEMS && (
            <button
              type="button"
              onClick={() =>
                setRows([
                  ...rows,
                  { key: nextKey.current++, productId: '', ...start(undefined, null, '') },
                ])
              }
              className={`${secondaryButtonClass} self-start`}
            >
              <Plus aria-hidden="true" className="size-5" />
              Mais um item
            </button>
          )}
        </Panel>
        <Panel icon={MessageSquareText} title="Recado">
          <TextAreaField
            label="Observações, se quiser"
            name="notes"
            maxLength={1000}
            required={false}
            hint="Vão junto no pedido. Por exemplo, a marca ou o dia da entrega."
          />
        </Panel>
      </Form>
      {creating !== undefined && (
        <NewProductDialog
          title="Novo produto"
          companyId={companyId}
          kind="PRODUCT"
          initial={{ forSale: false }}
          onCreate={(product) => {
            setAdded([...added, product]);
            change(creating, {
              productId: product.id,
              ...start(product, null, contactId),
            });
          }}
          onClose={() => setCreating(undefined)}
        />
      )}
    </>
  );
}

interface OrderedItem extends Terms {
  product: Product;
  offer: Offer | undefined;
  /** `null` enquanto não dá para entender o que foi digitado. */
  quantity: string | null;
}

/** O que a embalagem vira no estoque, e o mínimo do fornecedor. */
function RowNotes({ product, offer, quantity, package: pack, price }: OrderedItem) {
  if (!quantity) return null;
  const total = itemTotal(quantity, { package: pack, price });
  return (
    <div role="status" className="flex flex-col gap-1 empty:hidden">
      {pack && <p>Entra no estoque: {formatStock(quantity, product.unit)}.</p>}
      {total && <p>Valor: {formatReais(total)}.</p>}
      {offer && isBelowMinimum(quantity, offer) && (
        <p className="rounded-xl bg-alerta-claro px-4 py-2 font-medium">
          O mínimo deste fornecedor é{' '}
          {formatOrdered(toBuy('0', product.unit, offer), product.unit, offer.package)}.
        </p>
      )}
    </div>
  );
}

interface OtherSuppliersProps {
  product: Product;
  offer: Offer;
  /** Só os ativos. */
  contacts: Contact[];
}

/** Quem vende o mesmo item mais barato ou melhor, para decidir antes de salvar. */
function OtherSuppliers({ product: { suppliers, unit }, offer, contacts }: OtherSuppliersProps) {
  const active = suppliers.filter(({ id }) => contacts.some((contact) => contact.id === id));
  const cheapest = bestOffer(active, 'PRICE');
  const saving = cheapest && extraPrice(offer, cheapest);
  const finest = bestOffer(active, 'QUALITY');
  const isFiner = offer.quality !== null && (finest?.quality ?? 0) > offer.quality;
  const describe = (other: Offer) =>
    [
      formatUnitPrice(other, unit),
      other.quality && `qualidade ${QUALITIES[other.quality]!.toLowerCase()}`,
    ]
      .filter((part) => part)
      .join(', ');
  return (
    <div className="flex flex-col gap-1 text-sm empty:hidden">
      {saving && (
        <p>
          <strong>{cheapest.name}</strong> vende mais barato: {describe(cheapest)}.
        </p>
      )}
      {isFiner && (
        <p>
          <strong>{finest!.name}</strong> tem qualidade melhor: {describe(finest!)}.
        </p>
      )}
    </div>
  );
}

interface SummaryProps {
  items: (OrderedItem | null)[];
  freight: string | null;
  minOrder: string | null;
}

/** Total previsto. Sem o preço de algum item, não há como somar. */
function Summary({ items, freight, minOrder }: SummaryProps) {
  const known = items.flatMap((item) =>
    item?.quantity ? [{ ...item, quantity: item.quantity }] : [],
  );
  const subtotal = known.length > 0 && known.length === items.length ? itemsTotal(known) : null;
  const days = Math.max(...known.map(({ offer }) => offer?.deliveryDays ?? -1));
  return (
    <div role="status" className="flex flex-col gap-2 empty:hidden">
      {subtotal !== null && (
        <TotalBox label="Total previsto" value={formatReais(withFreight(subtotal, freight))} />
      )}
      {days >= 0 && <p>Entrega prevista {formatDelivery(days)}.</p>}
      {subtotal !== null && isUnder(subtotal, minOrder) && (
        <p className="rounded-xl bg-alerta-claro px-4 py-2 font-medium">
          O pedido mínimo deste fornecedor é {formatReais(minOrder!)}. Faltam{' '}
          {formatReais(difference(minOrder!, subtotal))}.
        </p>
      )}
    </div>
  );
}
