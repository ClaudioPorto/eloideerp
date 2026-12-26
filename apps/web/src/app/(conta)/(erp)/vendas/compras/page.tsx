import { Eye, Plus, ShoppingCart } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { periodFilter } from '../../../../../components/filters';
import { PageHeader } from '../../../../../components/page-header';
import { RowLink } from '../../../../../components/row-button';
import { cardClass, linkClass, primaryButtonClass } from '../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import {
  difference,
  formatOrdered,
  isUnder,
  replenish,
  suggestedTotal,
  type SuggestedOrder,
  withFreight,
} from '../../../../../lib/purchases';
import {
  type Company,
  type Contact,
  getContacts,
  getProducts,
  getPurchaseOrders,
  getVehicles,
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
      <Area capability="FINANCIAL">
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
  const { orders: suggested, productions } = replenish(products, [
    ...(demand?.needs ?? []),
    ...partNeeds(vehicles),
  ]);
  return (
    <>
      <section aria-labelledby="comprar" className="flex flex-col gap-3">
        <h2 id="comprar" className="text-xl font-semibold">
          Para comprar agora
        </h2>
        {demand && (
          <p>
            Já conta o que você precisa para {demand.reason}.{' '}
            <Link href="/vendas/compras" className={linkClass}>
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

interface SuggestedCardProps {
  order: SuggestedOrder;
  contact: Contact | undefined;
  search: Record<string, string>;
}

function SuggestedCard({ order: { supplier, items }, contact, search }: SuggestedCardProps) {
  const total = suggestedTotal(items);
  const minOrder = contact?.minOrder ?? null;
  const query = new URLSearchParams({ ...search, fornecedor: supplier?.id ?? 'nenhum' });
  return (
    <li className={`${cardClass} flex flex-col items-start gap-3 wrap-anywhere`}>
      <h3 className="text-lg font-semibold">{supplier?.name ?? 'Sem fornecedor definido'}</h3>
      <ul className="flex w-full flex-col divide-y divide-areia">
        {items.map(({ product, offer, quantity }) => (
          <li key={product.id} className="flex flex-wrap justify-between gap-x-4 py-2">
            <span>{product.name}</span>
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
