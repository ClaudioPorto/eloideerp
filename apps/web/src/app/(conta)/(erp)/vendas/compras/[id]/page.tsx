import { PackageCheck, ShoppingCart } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../../components/area';
import { Columns } from '../../../../../../components/columns';
import { PageHeader } from '../../../../../../components/page-header';
import { Panel } from '../../../../../../components/panel';
import { TotalBox } from '../../../../../../components/summary';
import { cardClass, linkClass } from '../../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../../lib/dates';
import { formatCnpj } from '../../../../../../lib/document';
import { formatReais } from '../../../../../../lib/money';
import { formatOrdered, itemsTotal, orderText, withFreight } from '../../../../../../lib/purchases';
import {
  type Company,
  getAccounts,
  getCards,
  getCategories,
  type PurchaseOrder,
} from '../../../../../../lib/session';
import { formatStock } from '../../../../../../lib/stock';
import { ShareDocument } from '../../share-document';
import { findOrder } from '../find-order';
import { OrderStatus } from '../status';
import { CancelOrder, ReceiveOrder } from './order-actions';

// Título fixo: um que dependesse do pedido sumiria por um instante a cada atualização da tela.
export const metadata: Metadata = { title: 'Pedido de compra' };

const day = (timestamp: string) => formatDate(todayInBrazil(new Date(timestamp)));

export default async function OrderPage({ params }: PageProps<'/vendas/compras/[id]'>) {
  const found = await findOrder((await params).id);
  if (!found) return <Area capability="FINANCIAL">{() => null}</Area>;
  const { company, order } = found;
  const name = company.establishments[0]?.tradeName ?? company.legalName;
  return (
    <>
      <div className="print:hidden">
        <PageHeader
          icon={ShoppingCart}
          title={`Pedido de compra ${order.number}`}
          parent={{ href: '/vendas/compras', label: 'Compras' }}
          actions={<OrderStatus status={order.status} />}
        />
      </div>
      <Columns
        layout="form"
        aside={
          <>
            <Expected order={order} />
            <Arrival company={company} order={order} />
          </>
        }
      >
        <Paper company={company} name={name} order={order} />
        {order.status === 'OPEN' && (
          <div className="print:hidden">
            <ShareDocument
              to="fornecedor"
              title={`Pedido de compra ${order.number}`}
              text={orderText(order, name)}
            />
          </div>
        )}
      </Columns>
    </>
  );
}

/** O pedido como o fornecedor vê. É a única parte que sai na impressão e no PDF. */
function Paper({ company, name, order }: { company: Company; name: string; order: PurchaseOrder }) {
  const cnpj = company.establishments[0]?.cnpj;
  return (
    <article
      aria-label="Pedido para o fornecedor"
      className={`${cardClass} flex flex-col gap-6 wrap-anywhere print:border-0 print:p-0 print:shadow-none`}
    >
      <header className="flex flex-wrap justify-between gap-x-8 gap-y-3">
        <div>
          <p className="text-xl font-bold">{name}</p>
          {cnpj && <p>CNPJ {formatCnpj(cnpj)}</p>}
        </div>
        <div>
          <h2 className="text-xl font-bold">Pedido {order.number}</h2>
          <p>Data: {day(order.createdAt)}</p>
        </div>
      </header>
      {order.supplier && (
        <div>
          <p className="text-sm">Fornecedor</p>
          <p className="font-semibold">{order.supplier.name}</p>
        </div>
      )}
      <ul className="flex flex-col divide-y divide-areia border-y border-areia">
        {order.items.map(({ productId, name, unit, quantity, package: pack, receivedQuantity }) => (
          <li
            key={productId}
            className="flex flex-wrap justify-between gap-x-6 py-3 break-inside-avoid"
          >
            <span className="font-medium">{name}</span>
            <span>
              {formatOrdered(quantity, unit, pack)}
              {receivedQuantity !== null && receivedQuantity !== quantity && (
                <strong> (chegou {formatStock(receivedQuantity, unit)})</strong>
              )}
            </span>
          </li>
        ))}
      </ul>
      {order.notes && (
        <div className="break-inside-avoid">
          <p className="text-sm">Observações</p>
          <p className="whitespace-pre-line">{order.notes}</p>
        </div>
      )}
    </article>
  );
}

/** Quanto a compra deve custar. É só para a pessoa: não vai no pedido do fornecedor. */
function Expected({ order: { items, freight } }: { order: PurchaseOrder }) {
  const total = itemsTotal(items);
  if (total === null) return null;
  return (
    <div className="flex flex-col gap-1 print:hidden">
      <TotalBox label="Total previsto" value={formatReais(withFreight(total, freight))} />
      {freight && <p className="px-4 text-sm">com {formatReais(freight)} de frete</p>}
    </div>
  );
}

/** O que aconteceu com a compra, ou os botões para dizer. */
async function Arrival({ company, order }: { company: Company; order: PurchaseOrder }) {
  const { status, expense, receivedAt, invoice } = order;
  if (status === 'CANCELLED') return <p className="print:hidden">Este pedido foi cancelado.</p>;
  if (receivedAt) {
    return (
      <div className="flex flex-col items-start gap-1 rounded-2xl bg-sucesso-claro p-5 print:hidden">
        <p className="font-medium">Chegou em {day(receivedAt)} e já está no estoque.</p>
        {invoice ? (
          <Link
            href={`/financeiro/notas/${invoice.id}`}
            className={`${linkClass} flex min-h-11 items-center`}
          >
            Ver a nota {invoice.number ?? 'de compra'}
          </Link>
        ) : expense ? (
          <Link
            href={expense.entryId ? '/financeiro' : '/financeiro/titulos'}
            className={`${linkClass} flex min-h-11 items-center`}
          >
            Ver no Financeiro
          </Link>
        ) : (
          <p>O valor não foi registrado no Financeiro.</p>
        )}
      </div>
    );
  }
  const [accounts, cards, categories] = await Promise.all([
    getAccounts(company.id),
    getCards(company.id),
    getCategories(company.id),
  ]);
  const active = <Item extends { archived: boolean }>(items: Item[]) =>
    items.filter(({ archived }) => !archived);
  return (
    <Panel icon={PackageCheck} title="A compra chegou?" className="print:hidden">
      <ReceiveOrder
        companyId={company.id}
        order={order}
        accounts={active(accounts)}
        cards={active(cards)}
        categories={active(categories)}
        today={todayInBrazil()}
      />
      <CancelOrder companyId={company.id} order={order} />
    </Panel>
  );
}
