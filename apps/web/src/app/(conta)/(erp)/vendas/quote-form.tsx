'use client';

import { CalendarDays, Package, Plus, Trash2, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Field, Form, SelectField, TextAreaField, text } from '../../../../components/form';
import { Panel } from '../../../../components/panel';
import { SummaryList, TotalBox } from '../../../../components/summary';
import { linkClass, secondaryButtonClass } from '../../../../components/ui';
import type { ActionResult } from '../../../../lib/api-client';
import { formatReais, parseReais } from '../../../../lib/money';
import {
  draftLine,
  draftTotal,
  formatQuantity,
  parseQuantity,
  typedAmount,
} from '../../../../lib/quote';
import { changeQuote, createQuote, type QuoteData } from '../../../../lib/sales-client';
import type { Contact, Product, Quote, Vehicle } from '../../../../lib/session';
import { UNITS } from '../../../../lib/units';
import { isTrip } from '../../../../lib/vehicles';
import { useRequestId } from '../../../../lib/use-request-id';
import { ContactPicker } from '../financeiro/picker';
import { ProductPicker } from './product-picker';

const MAX_ITEMS = 50;

interface Row {
  key: number;
  productId: string | null;
  description: string;
  quantity: string;
  unitPrice: string;
}

const EMPTY = { productId: null, description: '', quantity: '1', unitPrice: '' };

const invalid = (message: string): ActionResult => ({ ok: false, message });

interface QuoteFormProps {
  companyId: string;
  /** Só os ativos. */
  contacts: Contact[];
  /** Os ativos que se vendem e, ao editar, os que o orçamento já tem. */
  products: Product[];
  /** Os ativos, com o principal em primeiro. */
  /** Nulo se a empresa não usa veículos. */
  vehicles: Vehicle[] | null;
  today: string;
  /** Orçamento que está sendo editado ou copiado. */
  source?: Quote | undefined;
  /** Grava em cima de `source`, em vez de criar outro. */
  editing?: boolean;
}

export function QuoteForm({
  companyId,
  contacts,
  products,
  vehicles,
  today,
  source,
  editing = false,
}: QuoteFormProps) {
  const router = useRouter();
  const withRequestId = useRequestId();
  const nextKey = useRef(source?.items.length ?? 1);
  const [rows, setRows] = useState<Row[]>(
    source?.items.map(({ productId, description, quantity, unitPrice }, key) => ({
      key,
      productId: products.some(({ id }) => id === productId) ? productId : null,
      description,
      quantity: formatQuantity(quantity),
      unitPrice: typedAmount(unitPrice),
    })) ?? [{ key: 0, ...EMPTY }],
  );
  const [discount, setDiscount] = useState(
    source && Number(source.discount) > 0 ? typedAmount(source.discount) : '',
  );

  // Ao editar uma viagem sem veículo, continua sem: foi o que a pessoa escolheu.
  const wasWithout =
    editing &&
    !source?.vehicle &&
    products.some((product) => isTrip(product) && isIn(source, product));
  const [vehicleId, setVehicleId] = useState(
    source?.vehicle?.id ?? (wasWithout ? '' : (vehicles?.[0]?.id ?? '')),
  );

  // O que acabou de ser cadastrado aparece antes de a tela ser atualizada.
  const [added, setAdded] = useState<Product[]>([]);
  const allProducts = [
    ...products,
    ...added.filter(({ id }) => !products.some((product) => product.id === id)),
  ];

  const hasTrip = rows.some(({ productId }) =>
    isTrip(allProducts.find(({ id }) => id === productId)),
  );

  const change = (key: number, part: Partial<Row>) =>
    setRows(rows.map((row) => (row.key === key ? { ...row, ...part } : row)));

  /** Digitar o nome de um produto da lista é o mesmo que escolher. Apagar o nome solta o item. */
  function describe({ key, productId }: Row, description: string) {
    const typed = description.trim();
    const same = allProducts.find(({ name }) => name === typed)?.id;
    change(key, { description, productId: same ?? (typed ? productId : null) });
  }

  async function submit(data: FormData): Promise<ActionResult> {
    const items: QuoteData['items'] = [];
    for (const [index, row] of rows.entries()) {
      const quantity = parseQuantity(row.quantity);
      const unitPrice = parseReais(row.unitPrice);
      if (quantity === null)
        return invalid(`Item ${index + 1}: informe a quantidade, como 2 ou 1,5.`);
      if (unitPrice === null) {
        return invalid(`Item ${index + 1}: informe o preço em reais, como 1.234,56.`);
      }
      items.push({ productId: row.productId, description: row.description, quantity, unitPrice });
    }
    const off = discount.trim() ? parseReais(discount) : '0';
    if (off === null) return invalid('Informe o desconto em reais, como 10,00.');
    const quote: QuoteData = {
      contactId: text(data, 'contactId'),
      issueDate: text(data, 'issueDate'),
      validUntil: text(data, 'validUntil') || null,
      discount: off,
      notes: text(data, 'notes'),
      vehicleId: hasTrip ? vehicleId || null : null,
      items,
    };
    if (editing && source) {
      const result = await changeQuote(companyId, source.id, quote);
      if (result.ok) router.push(`/vendas/${source.id}`);
      return result;
    }
    return withRequestId(async (id) => {
      const result = await createQuote(companyId, { ...quote, id });
      if (result.ok) router.push(`/vendas/${id}`);
      return result;
    });
  }

  // Um cadastro arquivado só continua no orçamento que já é dele.
  const canKeep = editing || contacts.some((contact) => contact.id === source?.contact.id);
  return (
    <Form
      submitLabel="Salvar orçamento"
      submit={submit}
      onSuccess={() => router.refresh()}
      summary={
        <>
          <SummaryList
            items={[
              ['Itens', String(rows.length)],
              ['Soma dos itens', formatReais(draftTotal(rows, ''))],
            ]}
          />
          <Field
            label="Desconto em reais, se quiser"
            name="discount"
            inputMode="decimal"
            autoComplete="off"
            maxLength={24}
            required={false}
            value={discount}
            onChange={(event) => setDiscount(event.target.value)}
          />
          <TotalBox live label="Total" value={formatReais(draftTotal(rows, discount))} />
        </>
      }
    >
      <Panel icon={UserRound} title="Dados do cliente">
        <ContactPicker
          companyId={companyId}
          kind="INCOME"
          contacts={contacts}
          current={canKeep ? source?.contact : undefined}
          required
        />
      </Panel>
      <Panel icon={Package} title="Produtos e serviços">
        {rows.map((row, index) => {
          const { key, productId, description, quantity, unitPrice } = row;
          const unit = allProducts.find(({ id }) => id === productId)?.unit ?? 'UNIT';
          const total = draftLine({ quantity, unitPrice });
          return (
            <fieldset key={key} className="@container min-w-0 rounded-xl border border-areia p-4">
              <legend className="px-1 text-sm font-medium">Item {index + 1}</legend>
              <div className="grid gap-x-4 gap-y-3 @2xl:grid-cols-2">
                <ProductPicker
                  companyId={companyId}
                  products={allProducts}
                  item={{ productId, description, unitPrice }}
                  onPick={(item) => change(key, item)}
                  onCreate={(product) => setAdded([...added, product])}
                />
                <Field
                  label="Produto ou serviço"
                  name="description"
                  autoComplete="off"
                  maxLength={140}
                  value={description}
                  onChange={(event) => describe(row, event.target.value)}
                />
                <div className="grid grid-cols-2 gap-3">
                  <Field
                    label={unit === 'UNIT' ? 'Quantidade' : `Quantidade (${UNITS[unit].label})`}
                    name="quantity"
                    inputMode="decimal"
                    autoComplete="off"
                    maxLength={10}
                    value={quantity}
                    onChange={(event) => change(key, { quantity: event.target.value })}
                  />
                  <Field
                    label="Preço (R$)"
                    name="unitPrice"
                    inputMode="decimal"
                    autoComplete="off"
                    maxLength={24}
                    value={unitPrice}
                    onChange={(event) => change(key, { unitPrice: event.target.value })}
                  />
                </div>
                <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
                  <p className="wrap-anywhere">{total ? formatReais(total) : ''}</p>
                  {rows.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Tirar item ${index + 1}`}
                      onClick={() => setRows(rows.filter((row) => row.key !== key))}
                      className="flex min-h-11 items-center gap-2 font-medium text-acao"
                    >
                      <Trash2 aria-hidden="true" className="size-5" strokeWidth={1.75} />
                      Tirar
                    </button>
                  )}
                </div>
              </div>
            </fieldset>
          );
        })}
        {rows.length < MAX_ITEMS && (
          <button
            type="button"
            onClick={() => setRows([...rows, { key: nextKey.current++, ...EMPTY }])}
            className={`${secondaryButtonClass} self-start`}
          >
            <Plus aria-hidden="true" className="size-5" />
            Mais um item
          </button>
        )}

        {hasTrip && (vehicles || source?.vehicle) && (
          <VehicleField
            vehicles={vehicles ?? []}
            current={source?.vehicle ?? null}
            value={vehicleId}
            onChange={setVehicleId}
          />
        )}
      </Panel>
      <Panel icon={CalendarDays} title="Datas e observações">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Data"
            name="issueDate"
            type="date"
            autoComplete="off"
            defaultValue={editing ? source?.issueDate : today}
          />
          <Field
            label="Vale até, se quiser"
            name="validUntil"
            type="date"
            autoComplete="off"
            required={false}
            defaultValue={editing ? (source?.validUntil ?? '') : ''}
          />
        </div>
        <TextAreaField
          label="Observações, se quiser"
          name="notes"
          maxLength={1000}
          required={false}
          defaultValue={source?.notes ?? ''}
          hint="Aparecem para o cliente. Por exemplo, prazo de entrega e forma de pagamento."
        />
      </Panel>
    </Form>
  );
}

const isIn = (quote: Quote | undefined, product: Product) =>
  quote?.items.some(({ productId }) => productId === product.id) ?? false;

interface VehicleFieldProps {
  vehicles: Vehicle[];
  /** O do orçamento, que pode já estar arquivado. */
  current: Quote['vehicle'];
  value: string;
  onChange: (id: string) => void;
}

/** O custo de cada km da viagem é o do veículo. O cliente não vê. */
function VehicleField({ vehicles, current, value, onChange }: VehicleFieldProps) {
  const options = [...(current ? [current] : []), ...vehicles];
  if (options.length === 0) {
    return (
      <p>
        Para saber o lucro da viagem, cadastre o veículo em{' '}
        <Link href="/vendas/veiculos" className={linkClass}>
          Veículos
        </Link>
        .
      </p>
    );
  }
  return (
    <SelectField
      label="Veículo da viagem"
      name="vehicleId"
      required={false}
      options={{
        '': 'Não sei ainda',
        ...Object.fromEntries(options.map(({ id, name }) => [id, name])),
      }}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      hint="O custo de cada km é o dele. Não aparece para o cliente."
    />
  );
}
