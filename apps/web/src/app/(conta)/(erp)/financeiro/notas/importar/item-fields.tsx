'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Checkbox } from '../../../../../../components/checkbox';
import { Field, SelectField } from '../../../../../../components/form';
import { linkClass } from '../../../../../../components/ui';
import { formatReais, parseReais } from '../../../../../../lib/money';
import {
  type DraftItem,
  type ItemChoice,
  parseNoteQuantity,
  stockEntry,
  unitOf,
  unitsEachOf,
} from '../../../../../../lib/purchase-invoices';
import { parseQuantity } from '../../../../../../lib/quote';
import type { InvoiceData } from '../../../../../../lib/sales-client';
import type { Product } from '../../../../../../lib/session';
import { formatStock, isZero } from '../../../../../../lib/stock';
import { UNIT_GROUPS, UNITS } from '../../../../../../lib/units';
import { byId } from '../../options';

/** O que o item vira: o produto escolhido, o novo ou nada. */
const targetOf = ({ choice, kind, productUnit }: DraftItem, products: Product[]) =>
  choice === 'none'
    ? null
    : choice === 'new'
      ? { kind, unit: productUnit }
      : (products.find(({ id }) => id === choice) ?? null);

/** Linha pronta para a API ou o que falta, em português. */
export function readItem(
  item: DraftItem,
  products: Product[],
): InvoiceData['items'][number] | string {
  const { choice, name, kind, productUnit, forSale } = item;
  const quantity = parseNoteQuantity(item.quantity);
  const total = parseReais(item.total);
  const target = targetOf(item, products);
  const counts = target?.kind === 'PRODUCT';
  const unitsEach = counts ? parseQuantity(item.unitsEach) : '1';
  if (choice === 'new' && !name.trim()) return 'informe o nome para cadastrar.';
  if (quantity === null) return 'informe a quantidade, como 2 ou 1,5.';
  if (total === null || total.startsWith('-')) return 'informe o valor em reais, como 10,00.';
  if (unitsEach === null || isZero(unitsEach)) return 'informe quantas vêm em cada embalagem.';
  if (counts && stockEntry(quantity, unitsEach, target.unit) === null) {
    return `${UNITS[target.unit].many} são contadas inteiras. Confira a quantidade e a unidade.`;
  }
  return {
    ...{ code: item.code, unit: item.unit.trim() || null, quantity, unitsEach, total },
    description: item.description.trim() || name.trim() || 'Item',
    product:
      choice === 'none'
        ? null
        : choice === 'new'
          ? { kind, forSale, name: name.trim(), unit: productUnit }
          : { id: choice },
  };
}

interface ItemFieldsProps {
  position: number;
  item: DraftItem;
  /** Só os ativos. */
  products: Product[];
  supplierId: string | undefined;
  /** Se já mostra quantidade e valor para corrigir. No XML, eles vêm certos. */
  startsOpen: boolean;
  onChange: (change: Partial<DraftItem>) => void;
  onRemove: (() => void) | undefined;
}

export function ItemFields({
  position,
  item,
  products,
  supplierId,
  startsOpen,
  onChange,
  onRemove,
}: ItemFieldsProps) {
  const [open, setOpen] = useState(startsOpen);
  // Um quilo tem sempre um quilo: só pergunta quando a unidade muda ou se a pessoa quer corrigir.
  const [isPacked] = useState(item.unitsEach !== '1');
  const { description, unit, quantity, unitsEach, total, choice, kind, productUnit } = item;
  const target = targetOf(item, products);
  const amount = parseReais(total);
  const read = parseNoteQuantity(quantity);
  const each = parseQuantity(unitsEach);
  const entry =
    target?.kind === 'PRODUCT' && read && each ? stockEntry(read, each, target.unit) : null;
  const arrival =
    entry && target
      ? `Entram ${formatStock(entry, target.unit)} no estoque.`
      : 'Confira a quantidade e a unidade.';
  const ofKind = (wanted: Product['kind']) => byId(products.filter(({ kind }) => kind === wanted));

  function choose(next: ItemChoice) {
    const product = products.find(({ id }) => id === next);
    onChange({
      choice: next,
      ...(product && { unitsEach: unitsEachOf(product, unit, supplierId) }),
    });
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-xl border border-areia p-4">
      <legend className="px-1 text-sm font-medium">Item {position}</legend>
      {description && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="min-w-0 font-semibold wrap-anywhere">{description}</p>
          <p className="text-sm">
            {quantity} {unit} · {amount ? formatReais(amount) : 'sem valor'}
          </p>
        </div>
      )}
      <SelectField
        label="No seu cadastro"
        name="choice"
        options={{ new: 'Cadastrar como novo', none: 'Não cadastrar, só contar no valor' }}
        groups={{ Produtos: ofKind('PRODUCT'), Serviços: ofKind('SERVICE') }}
        value={choice}
        onChange={({ target }) => choose(target.value)}
      />
      {choice === 'new' && (
        <>
          <Field
            label="Nome no cadastro"
            name="name"
            autoComplete="off"
            maxLength={140}
            value={item.name}
            onChange={({ target }) => onChange({ name: target.value })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label="Tipo"
              name="kind"
              options={{ PRODUCT: 'Produto', SERVICE: 'Serviço' }}
              value={kind}
              onChange={({ target }) => onChange({ kind: target.value as Product['kind'] })}
            />
            <SelectField
              label="Unidade no estoque"
              name="unit"
              groups={UNIT_GROUPS}
              value={productUnit}
              onChange={({ target }) =>
                onChange({ productUnit: target.value as DraftItem['productUnit'] })
              }
            />
          </div>
          <Checkbox checked={item.forSale} onChange={(forSale) => onChange({ forSale })}>
            Eu também vendo este item
          </Checkbox>
        </>
      )}
      {item.isDoubtful && (
        <p className="rounded-xl bg-alerta-claro px-4 py-2 text-sm font-medium">
          A quantidade e o preço lidos não dão este valor. Compare com a nota.
        </p>
      )}
      {open ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field
            label="Quantidade"
            name="quantity"
            inputMode="decimal"
            autoComplete="off"
            maxLength={14}
            value={quantity}
            onChange={({ target }) => onChange({ quantity: target.value, isDoubtful: false })}
          />
          <Field
            label="Unidade na nota"
            name="noteUnit"
            autoComplete="off"
            required={false}
            maxLength={20}
            value={unit}
            onChange={({ target }) => onChange({ unit: target.value })}
          />
          <Field
            label="Valor total (R$)"
            name="itemTotal"
            inputMode="decimal"
            autoComplete="off"
            maxLength={24}
            value={total}
            onChange={({ target }) => onChange({ total: target.value, isDoubtful: false })}
          />
        </div>
      ) : (
        <button
          type="button"
          aria-label={`Corrigir quantidade e valor do item ${position}`}
          onClick={() => setOpen(true)}
          className={`${linkClass} min-h-11 self-start`}
        >
          Corrigir quantidade e valor
        </button>
      )}
      {target?.kind === 'PRODUCT' &&
        (open || isPacked || unitOf(unit) !== target.unit ? (
          <Field
            label={`${unit ? `Cada ${unit}` : 'Cada um'} da nota tem quantos (${UNITS[target.unit].label})?`}
            name="unitsEach"
            inputMode="decimal"
            autoComplete="off"
            maxLength={10}
            value={unitsEach}
            onChange={({ target }) => onChange({ unitsEach: target.value })}
            hint={arrival}
          />
        ) : (
          <p className="text-sm">{arrival}</p>
        ))}
      {onRemove && (
        <button
          type="button"
          aria-label={`Tirar item ${position}`}
          onClick={onRemove}
          className="flex min-h-11 items-center gap-2 self-end font-medium text-acao"
        >
          <Trash2 aria-hidden="true" className="size-5" strokeWidth={1.75} />
          Tirar
        </button>
      )}
    </fieldset>
  );
}
