'use client';

import { Award, BadgeDollarSign } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ChoiceField } from '../../../../../../components/choice-field';
import { Chip } from '../../../../../../components/icon-tile';
import { Quality } from '../../../../../../components/quality';
import {
  cardClass,
  cardTitleClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../../../../../../components/ui';
import { formatReais } from '../../../../../../lib/money';
import { buyFrom, formatUnitPrice } from '../../../../../../lib/offers';
import {
  bestOffer,
  extraPrice,
  type Focus,
  formatDelivery,
  type Offer,
  rankOffers,
  winner,
} from '../../../../../../lib/purchases';
import type { Contact, Product } from '../../../../../../lib/session';
import { formatStock } from '../../../../../../lib/stock';
import { UNITS } from '../../../../../../lib/units';
import { AddSupplier, EditSupplier, MakeMain, RemoveSupplier } from './supplier-forms';

interface SuppliersProps {
  companyId: string;
  product: Product;
  contacts: Contact[];
}

/** Quem vende este item, por quanto e com que qualidade, do melhor para o pior no que pesa mais. */
export function Suppliers({ companyId, product, contacts }: SuppliersProps) {
  const [focus, setFocus] = useState<Focus>('PRICE');
  const { suppliers, unit, archived } = product;
  const contactOf = ({ id }: Offer) => contacts.find((contact) => contact.id === id);
  const isActive = (offer: Offer) => contactOf(offer)?.archived === false;
  const active = rankOffers(suppliers.filter(isActive), focus);
  const cheapest = winner(active, 'PRICE');
  const finest = winner(active, 'QUALITY');
  const chosen = focus === 'PRICE' ? cheapest : finest;
  const reference = bestOffer(active, 'PRICE');
  return (
    <section
      id="fornecedores"
      aria-labelledby="titulo-fornecedores"
      className={`${cardClass} flex min-w-0 scroll-mt-4 flex-col items-start gap-4 lg:col-span-2`}
    >
      <h2 id="titulo-fornecedores" className={cardTitleClass}>
        Fornecedores
      </h2>
      <p>
        Diga por quanto cada um vende e que nota você dá ao produto dele. O estoque recebe em{' '}
        {UNITS[unit].many}.
      </p>
      {active.length > 1 && (
        <div className="w-full sm:max-w-md">
          <ChoiceField
            label="O que pesa mais para você?"
            name="focus"
            choices={[
              { value: 'PRICE', label: 'Menor preço', icon: BadgeDollarSign },
              { value: 'QUALITY', label: 'Melhor qualidade', icon: Award },
            ]}
            value={focus}
            onChange={setFocus}
          />
        </div>
      )}
      {active.length > 1 && !chosen && (
        <p role="status">
          {focus === 'PRICE'
            ? 'Informe o preço de pelo menos dois fornecedores para comparar.'
            : 'Dê nota a pelo menos dois fornecedores para comparar. Toque em “Editar”.'}
        </p>
      )}
      {suppliers.length > 0 && (
        <ol className="flex w-full flex-col gap-3">
          {[...active, ...suppliers.filter((offer) => !isActive(offer))].map((offer) => (
            <li
              key={offer.id}
              className={`flex min-w-0 flex-col gap-3 rounded-xl border p-4 wrap-anywhere ${offer === chosen ? 'border-sucesso bg-sucesso-claro/40' : 'border-areia'}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-semibold">{offer.name}</h3>
                    {offer === cheapest && <Chip tone="success">Menor preço</Chip>}
                    {offer === finest && <Chip tone="success">Melhor qualidade</Chip>}
                    {offer.id === product.supplier?.id && <Chip tone="neutral">Principal</Chip>}
                    {!isActive(offer) && <Chip tone="warning">Inativo</Chip>}
                  </div>
                  {offer.quality === null ? (
                    <p className="text-sm">Sem nota de qualidade</p>
                  ) : (
                    <p>
                      <Quality value={offer.quality} />
                    </p>
                  )}
                </div>
                <Price
                  offer={offer}
                  unit={unit}
                  extra={reference && extraPrice(offer, reference)}
                />
              </div>
              <Terms offer={offer} unit={unit} contact={contactOf(offer)} />
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                {isActive(offer) && !archived && (
                  <Link
                    href={buyFrom(product, offer)}
                    aria-label={`Comprar dele: ${offer.name}`}
                    className={offer === chosen ? primaryButtonClass : secondaryButtonClass}
                  >
                    Comprar dele
                  </Link>
                )}
                <EditSupplier companyId={companyId} product={product} offer={offer} />
                {offer.id !== product.supplier?.id && isActive(offer) && (
                  <MakeMain companyId={companyId} productId={product.id} offer={offer} />
                )}
                <RemoveSupplier companyId={companyId} productId={product.id} offer={offer} />
              </div>
            </li>
          ))}
        </ol>
      )}
      <AddSupplier
        companyId={companyId}
        product={product}
        contacts={contacts.filter(
          ({ id, archived }) => !archived && !suppliers.some((offer) => offer.id === id),
        )}
      />
    </section>
  );
}

interface OfferProps {
  offer: Offer;
  unit: Product['unit'];
}

/** O preço na unidade do estoque, que é o que dá para comparar. */
function Price({ offer, unit, extra }: OfferProps & { extra: string | null }) {
  const price = formatUnitPrice(offer, unit);
  if (!price) return <p className="text-sm">Sem preço</p>;
  return (
    <div className="sm:text-right">
      <p className="text-xl font-bold">{price}</p>
      {extra && (
        <p className="text-sm">
          {formatReais(extra)} a mais por {UNITS[unit].label}
        </p>
      )}
    </div>
  );
}

function Terms({ offer, unit, contact }: OfferProps & { contact: Contact | undefined }) {
  const { package: pack, price, minQuantity, deliveryDays } = offer;
  const terms = [
    pack
      ? `Vende em ${pack.name} (${formatStock(pack.quantity, unit)})${price === null ? '' : `, por ${formatReais(price)}`}`
      : `Vende por ${UNITS[unit].label}`,
    minQuantity !== null &&
      `Mínimo: ${
        pack
          ? `${formatStock(minQuantity, 'UNIT').replace(' un', '')} × ${pack.name}`
          : formatStock(minQuantity, unit)
      }`,
    deliveryDays !== null && `Entrega ${formatDelivery(deliveryDays)}`,
    contact?.minOrder && `Pedido mínimo: ${formatReais(contact.minOrder)}`,
    contact?.freight && `Frete: ${formatReais(contact.freight)}, à parte`,
  ].filter((term) => term);
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
      {terms.map((term) => (
        <p key={term as string}>{term}</p>
      ))}
    </div>
  );
}
