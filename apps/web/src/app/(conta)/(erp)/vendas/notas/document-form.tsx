'use client';

import { Package, Plus, Store, Trash2, Wrench } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type ReactNode, useRef, useState } from 'react';
import { type Choice, ChoiceField } from '../../../../../components/choice-field';
import { Field, Form, TextAreaField, text } from '../../../../../components/form';
import { cardClass, cardTitleClass, secondaryButtonClass } from '../../../../../components/ui';
import type { ActionResult } from '../../../../../lib/api-client';
import {
  changeFiscalDocument,
  createFiscalDocument,
  type FiscalDocumentData,
} from '../../../../../lib/fiscal-client';
import {
  formatServiceCode,
  itemsFor,
  KINDS,
  suggestKind,
} from '../../../../../lib/fiscal-documents';
import { formatReais, parseReais } from '../../../../../lib/money';
import {
  draftLine,
  draftTotal,
  formatQuantity,
  parseQuantity,
  typedAmount,
} from '../../../../../lib/quote';
import type { Contact, FiscalDocument, Product, Quote } from '../../../../../lib/session';
import { useRequestId } from '../../../../../lib/use-request-id';
import { ContactPicker } from '../../financeiro/picker';
import { ProductPicker } from '../product-picker';

type Kind = FiscalDocument['kind'];

const ICONS = { NFSE: Wrench, NFCE: Store, NFE: Package };

const CHOICES: Choice<Kind>[] = (['NFSE', 'NFCE', 'NFE'] as const).map((value) => ({
  value,
  label: KINDS[value].name,
  hint: KINDS[value].use,
  icon: ICONS[value],
}));

const MAX_ITEMS = 50;

interface Row {
  key: number;
  productId: string | null;
  description: string;
  quantity: string;
  unitPrice: string;
}

const EMPTY = { productId: null, description: '', quantity: '1', unitPrice: '' };

const toRows = (items: Quote['items'], firstKey: number): Row[] =>
  items.length === 0
    ? [{ key: firstKey, ...EMPTY }]
    : items.map(({ productId, description, quantity, unitPrice }, index) => ({
        key: firstKey + index,
        productId,
        description,
        quantity: formatQuantity(quantity),
        unitPrice: typedAmount(unitPrice),
      }));

const typedDiscount = (discount: string | undefined) =>
  discount && Number(discount) > 0 ? typedAmount(discount) : '';

const invalid = (message: string): ActionResult => ({ ok: false, message });

interface DocumentFormProps {
  companyId: string;
  /** Só os ativos. */
  contacts: Contact[];
  /** Os ativos que se vendem e os que a nota ou a venda já tem. */
  products: Product[];
  today: string;
  /** O da última nota: quem presta sempre o mesmo serviço não digita de novo. */
  lastServiceCode: string | null;
  /** Venda que preenche a nota. */
  sale?: Quote | undefined;
  /** Rascunho que está sendo mudado. */
  editing?: FiscalDocument;
}

export function DocumentForm({
  companyId,
  contacts,
  products,
  today,
  lastServiceCode,
  sale,
  editing,
}: DocumentFormProps) {
  const router = useRouter();
  const withRequestId = useRequestId();
  const [kind, setKind] = useState<Kind>(
    editing?.kind ?? (sale ? suggestKind(sale, products) : 'NFSE'),
  );
  const ofSale = (kind: Kind) => (sale ? itemsFor(kind, sale, products) : null);
  // O desconto é da venda inteira: dividido em duas notas, quem sabe é a pessoa.
  const saleDiscount = (kind: Kind) =>
    ofSale(kind)?.left.length === 0 ? typedDiscount(sale?.discount) : '';
  const [rows, setRows] = useState<Row[]>(() =>
    toRows(editing?.items ?? ofSale(kind)?.included ?? [], 0),
  );
  const nextKey = useRef(rows.length);
  const [discount, setDiscount] = useState(
    editing ? typedDiscount(editing.discount) : saleDiscount(kind),
  );
  // O que acabou de ser cadastrado aparece antes de a tela ser atualizada.
  const [added, setAdded] = useState<Product[]>([]);
  const isService = kind === 'NFSE';
  const allProducts = [
    ...products,
    ...added.filter(({ id }) => !products.some((product) => product.id === id)),
  ];
  const usable = allProducts.filter((product) => (product.kind === 'SERVICE') === isService);
  const left = ofSale(kind)?.left ?? [];

  const change = (key: number, part: Partial<Row>) =>
    setRows((rows) => rows.map((row) => (row.key === key ? { ...row, ...part } : row)));

  /** Cada nota leva só serviços ou só produtos: o que não cabe no tipo novo sai. */
  function changeKind(next: Kind) {
    setKind(next);
    if ((next === 'NFSE') === isService) return;
    const kept = sale
      ? toRows(ofSale(next)!.included, nextKey.current)
      : rows.filter(({ productId }) => !productId);
    const shown = kept.length > 0 ? kept : [{ key: nextKey.current, ...EMPTY }];
    nextKey.current += shown.length;
    setRows(shown);
    if (sale) setDiscount(saleDiscount(next));
  }

  /** Digitar o nome de um item da lista é o mesmo que escolher. Apagar o nome solta o item. */
  function describe({ key, productId }: Row, description: string) {
    const typed = description.trim();
    const same = usable.find(({ name }) => name === typed)?.id;
    change(key, { description, productId: same ?? (typed ? productId : null) });
  }

  async function submit(data: FormData): Promise<ActionResult> {
    const items: FiscalDocumentData['items'] = [];
    for (const [index, row] of rows.entries()) {
      const quantity = parseQuantity(row.quantity);
      const unitPrice = parseReais(row.unitPrice);
      if (quantity === null) {
        return invalid(`Item ${index + 1}: informe a quantidade, como 2 ou 1,5.`);
      }
      if (unitPrice === null) {
        return invalid(`Item ${index + 1}: informe o preço em reais, como 1.234,56.`);
      }
      items.push({ productId: row.productId, description: row.description, quantity, unitPrice });
    }
    const off = discount.trim() ? parseReais(discount) : '0';
    if (off === null) return invalid('Informe o desconto em reais, como 10,00.');
    const document: FiscalDocumentData = {
      kind,
      contactId: text(data, 'contactId') || null,
      competenceDate: text(data, 'competenceDate'),
      serviceCode: text(data, 'serviceCode') || null,
      discount: off,
      notes: text(data, 'notes'),
      items,
    };
    if (editing) {
      const result = await changeFiscalDocument(companyId, editing.id, document);
      if (result.ok) router.push(`/vendas/notas/${editing.id}`);
      return result;
    }
    return withRequestId(async (id) => {
      const quoteId = sale?.id ?? null;
      const result = await createFiscalDocument(companyId, { ...document, id, quoteId });
      if (result.ok) router.push(`/vendas/notas/${id}`);
      return result;
    });
  }

  const code = editing ? editing.serviceCode : lastServiceCode;
  return (
    <Form submitLabel="Salvar rascunho" submit={submit} onSuccess={() => router.refresh()}>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-5">
          <Block title="Tipo da nota">
            <ChoiceField
              label="O que você vendeu?"
              name="kind"
              choices={CHOICES}
              value={kind}
              onChange={changeKind}
            />
            {left.length > 0 && (
              <p className="rounded-xl bg-alerta-claro px-4 py-2 wrap-anywhere">
                Fica de fora desta nota: {left.map(({ description }) => description).join(', ')}.
                Prepare outra para {isService ? 'os produtos' : 'os serviços'}.
              </p>
            )}
          </Block>
          <Block title="Cliente">
            <ContactPicker
              companyId={companyId}
              kind="INCOME"
              contacts={contacts}
              current={editing?.contact ?? sale?.contact ?? null}
            />
          </Block>
          <Block title={isService ? 'Serviços prestados' : 'Produtos vendidos'}>
            {rows.map((row, index) => (
              <ItemFields
                key={row.key}
                companyId={companyId}
                products={usable}
                row={row}
                index={index}
                onChange={(part) => change(row.key, part)}
                onDescribe={(description) => describe(row, description)}
                onCreate={(product) => setAdded([...added, product])}
                onRemove={
                  rows.length > 1
                    ? () => setRows(rows.filter(({ key }) => key !== row.key))
                    : undefined
                }
              />
            ))}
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
          </Block>
          <Block title="Informações complementares">
            <TextAreaField
              label="Texto para a nota, se quiser"
              name="notes"
              maxLength={1000}
              required={false}
              defaultValue={editing?.notes ?? ''}
              hint="Por exemplo, garantia ou número da ordem de serviço."
            />
          </Block>
        </div>
        <Block title="Dados e resumo">
          <Field
            label={isService ? 'Dia do serviço' : 'Dia da venda'}
            name="competenceDate"
            type="date"
            autoComplete="off"
            max={today}
            defaultValue={editing?.competenceDate ?? sale?.sale?.date ?? today}
          />
          {isService && (
            <Field
              label="Código do serviço, se já souber"
              name="serviceCode"
              inputMode="numeric"
              autoComplete="off"
              placeholder="00.00.00"
              maxLength={10}
              required={false}
              defaultValue={code ? formatServiceCode(code) : ''}
              hint="Código de tributação nacional, com seis números. Está na lista do Emissor Nacional; na dúvida, pergunte ao contador."
            />
          )}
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
          <p
            role="status"
            className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-xl bg-acao-claro p-4 font-bold text-acao wrap-anywhere"
          >
            <span>Total da nota</span>{' '}
            <span className="text-xl">{formatReais(draftTotal(rows, discount))}</span>
          </p>
        </Block>
      </div>
    </Form>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={`${cardClass} flex min-w-0 flex-col gap-4`}>
      <h2 className={cardTitleClass}>{title}</h2>
      {children}
    </section>
  );
}

interface ItemFieldsProps {
  companyId: string;
  /** Só os que cabem neste tipo de nota. */
  products: Product[];
  row: Row;
  index: number;
  onChange: (part: Partial<Row>) => void;
  onDescribe: (description: string) => void;
  onCreate: (product: Product) => void;
  onRemove: (() => void) | undefined;
}

function ItemFields({
  companyId,
  products,
  row,
  index,
  onChange,
  onDescribe,
  onCreate,
  onRemove,
}: ItemFieldsProps) {
  const { productId, description, quantity, unitPrice } = row;
  const total = draftLine({ quantity, unitPrice });
  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-xl border border-areia p-4">
      <legend className="px-1 text-sm font-medium">Item {index + 1}</legend>
      <ProductPicker
        companyId={companyId}
        products={products}
        item={{ productId, description, unitPrice }}
        onPick={onChange}
        onCreate={onCreate}
      />
      <Field
        label="Descrição"
        name="description"
        autoComplete="off"
        maxLength={140}
        value={description}
        onChange={(event) => onDescribe(event.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Quantidade"
          name="quantity"
          inputMode="decimal"
          autoComplete="off"
          maxLength={10}
          value={quantity}
          onChange={(event) => onChange({ quantity: event.target.value })}
        />
        <Field
          label="Preço (R$)"
          name="unitPrice"
          inputMode="decimal"
          autoComplete="off"
          maxLength={24}
          value={unitPrice}
          onChange={(event) => onChange({ unitPrice: event.target.value })}
        />
      </div>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
        <p className="wrap-anywhere">{total ? formatReais(total) : ''}</p>
        {onRemove && (
          <button
            type="button"
            aria-label={`Tirar item ${index + 1}`}
            onClick={onRemove}
            className="flex min-h-11 items-center gap-2 font-medium text-acao"
          >
            <Trash2 aria-hidden="true" className="size-5" strokeWidth={1.75} />
            Tirar
          </button>
        )}
      </div>
    </fieldset>
  );
}
