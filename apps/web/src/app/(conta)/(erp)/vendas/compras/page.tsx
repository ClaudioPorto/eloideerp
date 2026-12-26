import { ShoppingCart } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { PageHeader } from '../../../../../components/page-header';
import {
  cardClass,
  linkClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import {
  difference,
  formatOrdered,
  isUnder,
  suggestedTotal,
  suggestOrders,
  type SuggestedOrder,
  withFreight,
} from '../../../../../lib/purchases';
import {
  type Company,
  type Contact,
  getContacts,
  getProducts,
  getPurchaseOrders,
  type PurchaseOrder,
} from '../../../../../lib/session';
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
        parent={{ href: '/vendas', label: 'Orçamentos e vendas' }}
      >
        O sistema monta os pedidos com o que está faltando. Você confere, muda o que quiser e envia
        ao fornecedor.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Purchases key={company.id} company={company} search={search} />}
      </Area>
    </>
  );
}

async function Purchases({ company, search }: { company: Company; search: Search }) {
  const [products, contacts, orders] = await Promise.all([
    getProducts(company.id),
    getContacts(company.id),
    getPurchaseOrders(company.id),
  ]);
  const demand = await readDemand(company.id, products, search);
  const suggested = suggestOrders(products, demand?.needs);
  const open = orders.filter(({ status }) => status === 'OPEN');
  const closed = orders.filter(({ status }) => status !== 'OPEN');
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
            <Link href="/vendas/produtos" className={linkClass}>
              Produtos e estoque
            </Link>
            .
          </p>
        )}
        <Link href="/vendas/compras/nova" className={`${secondaryButtonClass} self-start`}>
          Fazer outro pedido
        </Link>
      </section>
      {open.length > 0 && <Orders id="esperando" title="Esperando chegar" orders={open} />}
      {closed.length > 0 && <Orders id="anteriores" title="Anteriores" orders={closed} />}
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

function Orders({ id, title, orders }: { id: string; title: string; orders: PurchaseOrder[] }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      <ul className="grid gap-4 md:grid-cols-2">
        {orders.map(({ id, number, status, supplier, items, createdAt }) => (
          <li key={id} className={`${cardClass} flex flex-col gap-2 wrap-anywhere`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3>
                <Link href={`/vendas/compras/${id}`} className={`${linkClass} inline-block py-2`}>
                  Pedido {number}
                </Link>
              </h3>
              <OrderStatus status={status} />
            </div>
            {supplier && <p>{supplier.name}</p>}
            <p>{items.map(({ name }) => name).join(', ')}</p>
            <p className="text-sm">Feito em {formatDate(todayInBrazil(new Date(createdAt)))}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
