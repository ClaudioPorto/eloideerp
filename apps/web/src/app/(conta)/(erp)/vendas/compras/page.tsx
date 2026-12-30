import { Eye, Plus, Scale, ShoppingCart } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { periodFilter } from '../../../../../components/filters';
import { PageHeader } from '../../../../../components/page-header';
import { RowLink } from '../../../../../components/row-button';
import { Quality } from '../../../../../components/quality';
import {
  cardClass,
  linkClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import { FOCUS_IN_URL, formatUnitPrice, readFocus } from '../../../../../lib/offers';
import {
  difference,
  type Focus,
  formatOrdered,
  isUnder,
  type Offer,
  replenish,
  suggestedTotal,
  type SuggestedOrder,
  withActiveOffers,
  withFreight,
} from '../../../../../lib/purchases';
import {
  type Company,
  type Contact,
  getContacts,
  getProducts,
  getPurchaseOrders,
  getVehicles,
  type Product,
  type PurchaseOrder,
} from '../../../../../lib/session';
import { formatStock } from '../../../../../lib/stock';
import { periodsOf } from '../../../../../lib/table';
import { partNeeds } from '../../../../../lib/vehicles';
import { requireWorkspace } from '../../../../../lib/workspace';
import { readDemand, type Search } from './demand';
import { OrderStatus } from './status';

export const metadata: Metadata = { title: 'Compras' };

export default async function PurchasesPage({ searchParams }: PageProps<'/vendas/compras'>) {
  await requireWorkspace();
  const search = await searchParams;
  return (
    <>
      <PageHeader
        icon={ShoppingCart}
        title="Compras"
        parent={{ href: '/vendas/estoque', label: 'Estoque' }}
      >
        O sistema monta os pedidos com o que falta e com o que a previsão pede. Você confere, muda o
        que quiser e envia ao fornecedor.
      </PageHeader>
      <Area capability="FINANCIAL" feature="STOCK">
        {(company) => <Purchases key={company.id} company={company} search={search} />}
      </Area>
    </>
  );
}

async function Purchases({ company, search }: { company: Company; search: Search }) {
  const [products, contacts, orders, vehicles] = await Promise.all([
    getProducts(company.id),
    getContacts(company.id),
    getPurchaseOrders(company.id),
    getVehicles(company.id),
  ]);
  const demand = await readDemand(company.id, products, search);
  const focus = readFocus(search.foco);
  const { orders: suggested, productions } = replenish(
    focus ? withActiveOffers(products, contacts) : products,
    [...(demand?.needs ?? []), ...partNeeds(vehicles)],
    focus,
  );
  return (
    <>
      <section aria-labelledby="comprar" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="comprar" className="text-xl font-semibold">
            Para comprar agora
          </h2>
          <Link href="/vendas/compras/comparar" className={secondaryButtonClass}>
            <Scale aria-hidden="true" className="size-5" />
            Comparar fornecedores
          </Link>
        </div>
        {suggested.length > 0 && <FocusLinks focus={focus} search={demand?.search ?? {}} />}
        {demand && (
          <p>
            Já conta o que você precisa para {demand.reason}.{' '}
            <Link
              href={focus ? `?foco=${FOCUS_IN_URL[focus]}` : '/vendas/compras'}
              className={linkClass}
            >
              Ver sem isso
            </Link>
          </p>
        )}
        {productions.length > 0 && (
          <p className="wrap-anywhere">
            Já conta o que você vai gastar para fazer{' '}
            {productions
              .map(({ product: { name, unit }, quantity }) =>
                quantity ? `${name} (${formatStock(quantity, unit)})` : name,
              )
              .join(', ')}
            .
          </p>
        )}
        {suggested.length > 0 ? (
          <ul className="grid gap-4 md:grid-cols-2">
            {suggested.map((order) => (
              <SuggestedCard
                key={order.supplier?.id ?? ''}
                order={order}
                contact={contacts.find(({ id }) => id === order.supplier?.id)}
                focus={focus}
                search={demand?.search ?? {}}
              />
            ))}
          </ul>
        ) : (
          <p>
            Nada faltando. Os avisos usam o estoque que você informou em{' '}
            <Link href="/vendas/estoque" className={linkClass}>
              Estoque
            </Link>
            .
          </p>
        )}
      </section>
      <Orders orders={orders} />
    </>
  );
}

const FOCUSES: { focus: Focus | null; label: string; explanation: string }[] = [
  {
    focus: null,
    label: 'Fornecedor principal',
    explanation: 'Cada item vai para o fornecedor principal dele.',
  },
  {
    focus: 'PRICE',
    label: 'Menor preço',
    explanation:
      'Cada item vai para quem vende mais barato, sem contar o frete. Sem preço informado, fica com o principal.',
  },
  {
    focus: 'QUALITY',
    label: 'Melhor qualidade',
    explanation:
      'Cada item vai para quem tem a melhor nota. Sem nota de qualidade, fica com o principal.',
  },
];

/** De quem comprar: muda só a sugestão, e não o fornecedor principal. */
function FocusLinks({ focus, search }: { focus: Focus | null; search: Record<string, string> }) {
  return (
    <div className="flex flex-col gap-2">
      <nav aria-label="O que pesa mais nesta compra?" className="flex flex-wrap gap-2">
        {FOCUSES.map(({ focus: option, label }) => (
          <Link
            key={label}
            href={`/vendas/compras?${new URLSearchParams({ ...search, ...(option && { foco: FOCUS_IN_URL[option] }) })}`}
            aria-current={option === focus ? 'true' : undefined}
            scroll={false}
            className="inline-flex min-h-11 items-center rounded-xl border border-primaria/60 bg-white px-4 font-medium transition-colors hover:bg-primaria-claro aria-[current]:border-acao aria-[current]:bg-acao-claro aria-[current]:text-acao"
          >
            {label}
          </Link>
        ))}
      </nav>
      <p>{FOCUSES.find((option) => option.focus === focus)!.explanation}</p>
    </div>
  );
}

interface SuggestedCardProps {
  focus: Focus | null;
  order: SuggestedOrder;
  contact: Contact | undefined;
  search: Record<string, string>;
}

function SuggestedCard({ focus, order: { supplier, items }, contact, search }: SuggestedCardProps) {
  const total = suggestedTotal(items);
  const minOrder = contact?.minOrder ?? null;
  const query = new URLSearchParams({
    ...search,
    ...(focus && { foco: FOCUS_IN_URL[focus] }),
    fornecedor: supplier?.id ?? 'nenhum',
  });
  return (
    <li className={`${cardClass} flex flex-col items-start gap-3 wrap-anywhere`}>
      <h3 className="text-lg font-semibold">{supplier?.name ?? 'Sem fornecedor definido'}</h3>
      <ul className="flex w-full flex-col divide-y divide-areia">
        {items.map(({ product, offer, quantity }) => (
          <li key={product.id} className="flex flex-wrap justify-between gap-x-4 py-2">
            <span className="flex min-w-0 flex-col">
              {product.name}
              {offer && <OfferNotes offer={offer} unit={product.unit} />}
            </span>
            <span className="font-medium">
              {quantity
                ? formatOrdered(quantity, product.unit, offer?.package ?? null)
                : 'Diga quanto'}
            </span>
          </li>
        ))}
      </ul>
      {total && (
        <p className="font-semibold">
          Total previsto: {formatReais(withFreight(total, contact?.freight ?? null))}
          {contact?.freight && (
            <span className="font-normal"> com {formatReais(contact.freight)} de frete</span>
          )}
        </p>
      )}
      {total && isUnder(total, minOrder) && (
        <p className="rounded-xl bg-alerta-claro px-4 py-2">
          Abaixo do pedido mínimo de {formatReais(minOrder!)}. Faltam{' '}
          {formatReais(difference(minOrder!, total))}.
        </p>
      )}
      <Link
        href={`/vendas/compras/nova?${query}`}
        aria-label={`Conferir o pedido ${supplier ? `de ${supplier.name}` : 'sem fornecedor'}`}
        className={primaryButtonClass}
      >
        Conferir o pedido
      </Link>
    </li>
  );
}

/** Por que este fornecedor: o preço por unidade e a nota. */
function OfferNotes({ offer, unit }: { offer: Offer; unit: Product['unit'] }) {
  const price = formatUnitPrice(offer, unit);
  if (!price && !offer.quality) return null;
  return (
    <span className="flex flex-wrap gap-x-3 text-sm">
      {price}
      {offer.quality && <Quality value={offer.quality} />}
    </span>
  );
}

const STATUSES: Record<PurchaseOrder['status'], string> = {
  OPEN: 'Esperando chegar',
  RECEIVED: 'Chegou',
  CANCELLED: 'Cancelado',
};

function Orders({ orders }: { orders: PurchaseOrder[] }) {
  const today = todayInBrazil();
  return (
    <section aria-labelledby="pedidos" className="flex flex-col gap-3">
      <h2 id="pedidos" className="text-xl font-semibold">
        Pedidos de compra
      </h2>
      <DataTable
        label="Pedidos de compra"
        searchLabel="Buscar por número, fornecedor ou item"
        title="number"
        columns={[
          { key: 'number', label: 'Pedido', sorts: true },
          { key: 'supplier', label: 'Fornecedor', sorts: true },
          { key: 'items', label: 'Itens' },
          { key: 'date', label: 'Feito em', sorts: true },
          { key: 'received', label: 'Chegou em', sorts: true, wide: true },
          { key: 'status', label: 'Situação' },
        ]}
        filters={[
          { key: 'status', label: 'Situação', all: 'Todas', options: STATUSES },
          periodFilter('Feito em'),
        ]}
        action={
          <Link href="/vendas/compras/nova" className={primaryButtonClass}>
            <Plus aria-hidden="true" className="size-5" />
            Novo pedido
          </Link>
        }
        empty="Nenhum pedido de compra ainda."
        rows={orders.map(({ id, number, status, supplier, items, createdAt, receivedAt }) => {
          const date = todayInBrazil(new Date(createdAt));
          const names = items.map(({ name }) => name).join(', ');
          return {
            id,
            search: `Pedido ${number} ${supplier?.name ?? ''} ${names}`,
            sort: { number, supplier: supplier?.name ?? null, date, received: receivedAt },
            filters: { status: [status], periodo: periodsOf(date, today) },
            cells: {
              number: (
                <Link href={`/vendas/compras/${id}`} className={`${linkClass} inline-block py-1.5`}>
                  Pedido {number}
                </Link>
              ),
              supplier: supplier?.name ?? null,
              items: names,
              date: formatDate(date),
              received: receivedAt && formatDate(todayInBrazil(new Date(receivedAt))),
              status: <OrderStatus status={status} />,
            },
            actions: (
              <RowLink
                icon={Eye}
                label="Ver"
                item={`pedido ${number}`}
                href={`/vendas/compras/${id}`}
              />
            ),
          };
        })}
      />
    </section>
  );
}
