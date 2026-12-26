'use client';

import { Boxes, Package } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AddForm } from '../../../../../../components/add-form';
import { ChoiceField } from '../../../../../../components/choice-field';
import { Field, text } from '../../../../../../components/form';
import { InlineForm } from '../../../../../../components/inline-form';
import { linkClass } from '../../../../../../components/ui';
import type { ActionResult } from '../../../../../../lib/api-client';
import { parseReais } from '../../../../../../lib/money';
import type { Offer } from '../../../../../../lib/purchases';
import { formatQuantity, parseQuantity, typedAmount } from '../../../../../../lib/quote';
import {
  changeProduct,
  removeSupplier,
  saveSupplier,
  type SupplierTerms,
} from '../../../../../../lib/sales-client';
import type { Contact, Product } from '../../../../../../lib/session';
import {
  formatStock,
  isZero,
  packageSize,
  recipeMeasures,
  toMeasured,
} from '../../../../../../lib/stock';
import { ContactPicker } from '../../../financeiro/picker';
import { type Measured, MeasureField } from '../measure-field';

interface ProductProps {
  companyId: string;
  product: Product;
}

const invalid = (message: string): ActionResult => ({ ok: false, message });

export function AddSupplier({
  companyId,
  product,
  contacts,
}: ProductProps & {
  /** Só os ativos que ainda não estão na lista. */
  contacts: Contact[];
}) {
  const [draft, setDraft] = useState<PackageDraft>(emptyPackage);
  return (
    <AddForm
      label="Adicionar fornecedor"
      submit={async (data) => {
        const result = await sendTerms(data, product, draft, (terms) =>
          saveSupplier(companyId, product.id, text(data, 'contactId'), terms),
        );
        if (result.ok) setDraft(emptyPackage);
        return result;
      }}
    >
      <ContactPicker
        companyId={companyId}
        kind="EXPENSE"
        contacts={contacts}
        required
        supplierTerms
      />
      <TermsFields product={product} draft={draft} onChange={setDraft} />
    </AddForm>
  );
}

export function EditSupplier({ companyId, product, offer }: ProductProps & { offer: Offer }) {
  const [draft, setDraft] = useState(() => draftOf(offer.package, product));
  return (
    <InlineForm
      label="Editar"
      item={offer.name}
      submitLabel="Salvar"
      submit={(data) =>
        sendTerms(data, product, draft, (terms) =>
          saveSupplier(companyId, product.id, offer.id, terms),
        )
      }
    >
      <TermsFields product={product} offer={offer} draft={draft} onChange={setDraft} />
    </InlineForm>
  );
}

interface OfferProps {
  companyId: string;
  productId: string;
  offer: Offer;
}

export function MakeMain({ companyId, productId, offer }: OfferProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        aria-label={`Deixar ${offer.name} como principal`}
        onClick={async () => {
          setPending(true);
          const result = await changeProduct(companyId, productId, { supplierId: offer.id });
          setPending(false);
          setError(result.ok ? undefined : result.message);
          if (result.ok) router.refresh();
        }}
        className={`${linkClass} min-h-11 disabled:opacity-60`}
      >
        Deixar como principal
      </button>
      <p role="alert" className="font-medium empty:hidden">
        {error}
      </p>
    </div>
  );
}

export function RemoveSupplier({ companyId, productId, offer }: OfferProps) {
  return (
    <InlineForm
      label="Tirar"
      item={offer.name}
      submitLabel="Confirmar"
      submit={() => removeSupplier(companyId, productId, offer.id)}
    >
      <p>O fornecedor continua cadastrado, e os pedidos já feitos não mudam.</p>
    </InlineForm>
  );
}

interface PackageDraft {
  way: 'LOOSE' | 'PACKAGE';
  name: string;
  /** Quantas vêm dentro. */
  count: string;
  /** De quanto é cada uma. Só no que é contado em quilos. */
  size: Measured;
}

const emptyPackage: PackageDraft = {
  way: 'PACKAGE',
  name: '',
  count: '',
  size: { quantity: '', measure: 'g' },
};

/** Depois de gravada, a embalagem é uma só: "caixa com 12 de 300 ml", com 3,6 kg. */
const draftOf = (pack: Offer['package'], { unit }: Product): PackageDraft =>
  pack
    ? {
        way: 'PACKAGE',
        name: pack.name,
        count: unit === 'UNIT' ? formatQuantity(pack.quantity) : '1',
        size: toMeasured(pack.quantity, unit),
      }
    : { ...emptyPackage, way: 'LOOSE' };

/** Lê o formulário e envia; sem números que dê para entender, nem envia. */
async function sendTerms(
  data: FormData,
  product: Product,
  { way, name, count, size }: PackageDraft,
  send: (terms: SupplierTerms) => Promise<ActionResult>,
): Promise<ActionResult> {
  const optional = (field: string, parse: (typed: string) => string | null) => {
    const typed = text(data, field).trim();
    return typed ? (parse(typed) ?? undefined) : null;
  };
  let pack: Offer['package'] = null;
  if (way === 'PACKAGE') {
    const weighed = product.unit !== 'UNIT';
    const quantity = packageSize(count, weighed ? size : null, product);
    if (!quantity) return invalid('Informe quanto vem na embalagem, como 12.');
    const inside =
      count.trim() === '1' ? '' : ` com ${count.trim()} de ${size.quantity} ${size.measure}`;
    pack = { name: `${name.trim()}${weighed ? inside : ''}`, quantity };
  }
  const price = optional('price', parseReais);
  if (price === undefined) return invalid('Informe o preço em reais, como 72,00.');
  const minQuantity = optional('minQuantity', parseQuantity);
  if (minQuantity === undefined || (minQuantity && isZero(minQuantity))) {
    return invalid('Informe a quantidade mínima, como 2, ou deixe em branco.');
  }
  const days = optional('deliveryDays', (typed) => (/^\d{1,3}$/.test(typed) ? typed : null));
  if (days === undefined) return invalid('Informe o prazo em dias, como 3, ou deixe em branco.');
  return send({
    package: pack,
    price,
    minQuantity,
    deliveryDays: days === null ? null : Number(days),
  });
}

interface TermsFieldsProps {
  product: Product;
  offer?: Offer;
  draft: PackageDraft;
  onChange: (draft: PackageDraft) => void;
}

function TermsFields({ product, offer, draft, onChange }: TermsFieldsProps) {
  const weighed = product.unit !== 'UNIT';
  const [each, plural] = weighed ? ['quilo', 'quilos'] : ['unidade', 'unidades'];
  const packed = draft.way === 'PACKAGE';
  const inside = packed ? packageSize(draft.count, weighed ? draft.size : null, product) : null;
  const optional = { autoComplete: 'off', required: false, inputMode: 'decimal' } as const;
  return (
    <>
      <ChoiceField
        label="Como ele vende?"
        name="way"
        choices={[
          {
            value: 'PACKAGE',
            label: 'Em embalagem',
            hint: 'Caixa, fardo, pacote ou saco',
            icon: Boxes,
          },
          { value: 'LOOSE', label: `Por ${each}`, icon: Package },
        ]}
        value={draft.way}
        onChange={(way) => onChange({ ...draft, way })}
      />
      {packed && (
        <>
          <Field
            label="Qual embalagem?"
            name="package"
            autoComplete="off"
            maxLength={30 + (offer?.package?.name.length ?? 0)}
            value={draft.name}
            onChange={({ target }) => onChange({ ...draft, name: target.value })}
            hint="Por exemplo, caixa."
          />
          <Field
            label="Quantas unidades vêm dentro?"
            name="count"
            inputMode="decimal"
            autoComplete="off"
            maxLength={10}
            value={draft.count}
            onChange={({ target }) => onChange({ ...draft, count: target.value })}
            {...(weighed && { hint: 'Um saco de 25 kg é 1.' })}
          />
          {weighed && (
            <MeasureField
              label="De quanto é cada uma?"
              measures={recipeMeasures(product)}
              hint="Se souber o peso, use g ou kg. É mais exato que ml."
              value={draft.size}
              onChange={(size) => onChange({ ...draft, size })}
            />
          )}
          {inside && (
            <p role="status">
              Cada {draft.name.trim() || 'embalagem'} que chegar soma{' '}
              <strong>{formatStock(inside, product.unit)}</strong> no estoque.
            </p>
          )}
        </>
      )}
      <Field
        label={`Preço de cada ${packed ? 'embalagem' : each} em reais, se souber`}
        name="price"
        maxLength={24}
        defaultValue={offer?.price ? typedAmount(offer.price) : ''}
        {...optional}
      />
      <Field
        label={`Mínimo que ele vende, em ${packed ? 'embalagens' : plural}, se tiver`}
        name="minQuantity"
        maxLength={10}
        defaultValue={offer?.minQuantity ? formatQuantity(offer.minQuantity) : ''}
        {...optional}
      />
      <Field
        label="Entrega em quantos dias, se souber"
        name="deliveryDays"
        maxLength={3}
        defaultValue={offer?.deliveryDays ?? ''}
        {...optional}
        inputMode="numeric"
      />
    </>
  );
}
