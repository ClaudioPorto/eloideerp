'use client';

import { Boxes, Package } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AddForm } from '../../../../../../components/add-form';
import { ChoiceField } from '../../../../../../components/choice-field';
import { Field, SelectField, text } from '../../../../../../components/form';
import { InlineForm } from '../../../../../../components/inline-form';
import { linkClass } from '../../../../../../components/ui';
import type { ActionResult } from '../../../../../../lib/api-client';
import { parseReais } from '../../../../../../lib/money';
import { QUALITIES } from '../../../../../../lib/offers';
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
import { isMass, isWhole, UNITS } from '../../../../../../lib/units';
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
  const [draft, setDraft] = useState(emptyPackage(product));
  return (
    <AddForm
      label="Adicionar fornecedor"
      submit={async (data) => {
        const result = await sendTerms(data, product, draft, (terms) =>
          saveSupplier(companyId, product.id, text(data, 'contactId'), terms),
        );
        if (result.ok) setDraft(emptyPackage(product));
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
        aria-label={`Deixar como principal: ${offer.name}`}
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
  /** De quanto é cada uma. Só no que é medido, como em quilo ou litro. */
  size: Measured;
}

const emptyPackage = ({ unit }: Product): PackageDraft => ({
  way: 'PACKAGE',
  name: '',
  count: '',
  size: { quantity: '', measure: UNITS[unit].label },
});

/** Depois de gravada, a embalagem é uma só: "caixa com 12 de 300 ml", com 3,6 kg. */
const draftOf = (pack: Offer['package'], product: Product): PackageDraft =>
  pack
    ? {
        way: 'PACKAGE',
        name: pack.name,
        count: isWhole(product.unit) ? formatQuantity(pack.quantity) : '1',
        size: toMeasured(pack.quantity, product.unit),
      }
    : { ...emptyPackage(product), way: 'LOOSE' };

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
    const weighed = !isWhole(product.unit);
    const quantity = packageSize(count, weighed ? size : null, product);
    if (!quantity) {
      return invalid(
        weighed
          ? 'Informe quanto vem na embalagem, como 12.'
          : 'Informe quantas unidades vêm na embalagem, em número inteiro, como 12.',
      );
    }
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
    quality: Number(text(data, 'quality').replace('nota-', '')) || null,
  });
}

/** Uma chave só com número iria para o começo da lista, em ordem crescente. */
const qualityKey = (quality: number) => `nota-${quality}`;
const QUALITY_OPTIONS = {
  '': 'Ainda não sei',
  ...Object.fromEntries(
    [5, 4, 3, 2, 1].map((quality) => [qualityKey(quality), `${quality}, ${QUALITIES[quality]}`]),
  ),
};

interface TermsFieldsProps {
  product: Product;
  offer?: Offer;
  draft: PackageDraft;
  onChange: (draft: PackageDraft) => void;
}

function TermsFields({ product, offer, draft, onChange }: TermsFieldsProps) {
  const weighed = !isWhole(product.unit);
  const { one: each, many: plural, label } = UNITS[product.unit];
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
            hint="Caixa, fardo, pacote ou saco."
          />
          <Field
            label="Quantas unidades vêm dentro?"
            name="count"
            inputMode="decimal"
            autoComplete="off"
            maxLength={10}
            value={draft.count}
            onChange={({ target }) => onChange({ ...draft, count: target.value })}
            hint={
              weighed
                ? `Uma embalagem de 25 ${label} é 1.`
                : `Cada uma igual a “${product.name}”. Se for de outro tamanho, cadastre outro produto.`
            }
          />
          {weighed && (
            <MeasureField
              label="De quanto é cada uma?"
              measures={recipeMeasures(product)}
              hint={
                isMass(product.unit)
                  ? 'Se souber o peso, use g ou kg. É mais exato que ml.'
                  : undefined
              }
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
      <SelectField
        label="Que nota você dá à qualidade do produto dele?"
        name="quality"
        required={false}
        options={QUALITY_OPTIONS}
        defaultValue={offer?.quality ? qualityKey(offer.quality) : ''}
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
