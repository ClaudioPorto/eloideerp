import { Chip } from '../../../../../../components/icon-tile';
import { cardClass, cardTitleClass } from '../../../../../../components/ui';
import { formatReais } from '../../../../../../lib/money';
import { cheapest, formatDelivery, type Offer, unitPrice } from '../../../../../../lib/purchases';
import type { Contact, Product } from '../../../../../../lib/session';
import { formatStock } from '../../../../../../lib/stock';
import { UNITS } from '../../../../../../lib/units';
import { AddSupplier, EditSupplier, MakeMain, RemoveSupplier } from './supplier-forms';

interface SuppliersProps {
  companyId: string;
  product: Product;
  contacts: Contact[];
}

/** Quem vende este item e como: embalagem, preço, mínimo e prazo de cada um. */
export function Suppliers({ companyId, product, contacts }: SuppliersProps) {
  const { suppliers, supplier: main } = product;
  const best = cheapest(suppliers);
  return (
    <section
      aria-labelledby="fornecedores"
      className={`${cardClass} flex min-w-0 flex-col items-start gap-3 lg:col-span-2`}
    >
      <h2 id="fornecedores" className={cardTitleClass}>
        Fornecedores
      </h2>
      <p>
        Diga como cada um vende. Você compra na embalagem dele, e o estoque recebe em{' '}
        {UNITS[product.unit].many}.
      </p>
      {suppliers.length > 0 && (
        <ul className="grid w-full gap-4 md:grid-cols-2">
          {suppliers.map((offer) => (
            <li
              key={offer.id}
              className="flex min-w-0 flex-col gap-1 rounded-xl border border-areia p-4 wrap-anywhere"
            >
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{offer.name}</h3>
                {offer.id === main?.id && <Chip tone="neutral">Principal</Chip>}
                {offer === best && <Chip tone="success">Menor preço</Chip>}
              </div>
              <Terms
                offer={offer}
                unit={product.unit}
                contact={contacts.find(({ id }) => id === offer.id)}
              />
              <div className="mt-1 flex flex-wrap gap-x-6">
                <EditSupplier companyId={companyId} product={product} offer={offer} />
                {offer.id !== main?.id && (
                  <MakeMain companyId={companyId} productId={product.id} offer={offer} />
                )}
                <RemoveSupplier companyId={companyId} productId={product.id} offer={offer} />
              </div>
            </li>
          ))}
        </ul>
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

interface TermsProps {
  offer: Offer;
  unit: Product['unit'];
  contact: Contact | undefined;
}

function Terms({ offer, unit, contact }: TermsProps) {
  const { package: pack, price, minQuantity, deliveryDays } = offer;
  const each = unitPrice(offer);
  const { label } = UNITS[unit];
  return (
    <>
      <p>
        {pack
          ? `Vende em ${pack.name} (${formatStock(pack.quantity, unit)})`
          : `Vende por ${label}`}
      </p>
      {price !== null && (
        <p>
          <strong>{formatReais(price)}</strong>
          {pack && each ? `, ou ${formatReais(each)} por ${label}` : ` por ${label}`}
        </p>
      )}
      {minQuantity !== null && (
        <p className="text-sm">
          Mínimo:{' '}
          {pack
            ? `${formatStock(minQuantity, 'UNIT').replace(' un', '')} × ${pack.name}`
            : formatStock(minQuantity, unit)}
        </p>
      )}
      {deliveryDays !== null && <p className="text-sm">Entrega {formatDelivery(deliveryDays)}</p>}
      {contact?.minOrder && (
        <p className="text-sm">Pedido mínimo: {formatReais(contact.minOrder)}</p>
      )}
      {contact?.freight && <p className="text-sm">Frete: {formatReais(contact.freight)}</p>}
    </>
  );
}
