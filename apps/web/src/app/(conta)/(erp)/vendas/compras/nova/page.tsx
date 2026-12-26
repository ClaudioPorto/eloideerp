import { ShoppingCart } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../../components/area';
import { PageHeader } from '../../../../../../components/page-header';
import { replenish } from '../../../../../../lib/purchases';
import { type Company, getContacts, getProducts, getVehicles } from '../../../../../../lib/session';
import { partNeeds } from '../../../../../../lib/vehicles';
import { requireWorkspace } from '../../../../../../lib/workspace';
import { readDemand, type Search } from '../demand';
import { OrderForm } from './order-form';

export const metadata: Metadata = { title: 'Novo pedido de compra' };

export default async function NewOrderPage({ searchParams }: PageProps<'/vendas/compras/nova'>) {
  await requireWorkspace();
  const search = await searchParams;
  return (
    <>
      <PageHeader
        icon={ShoppingCart}
        title="Novo pedido de compra"
        parent={{ href: '/vendas/compras', label: 'Compras' }}
      >
        Confira e salve. Nada é enviado sozinho: depois você manda ao fornecedor.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <NewOrder key={company.id} company={company} search={search} />}
      </Area>
    </>
  );
}

/** Com `fornecedor`, começa com o que o sistema sugere comprar dele. */
async function NewOrder({ company, search }: { company: Company; search: Search }) {
  const [products, contacts, vehicles] = await Promise.all([
    getProducts(company.id),
    getContacts(company.id),
    getVehicles(company.id),
  ]);
  const demand = await readDemand(company.id, products, search);
  const suggested = replenish(products, [
    ...(demand?.needs ?? []),
    ...partNeeds(vehicles),
  ]).orders.find(({ supplier }) => (supplier?.id ?? 'nenhum') === search.fornecedor);
  const active = contacts.filter(({ archived }) => !archived);
  return (
    <OrderForm
      companyId={company.id}
      contacts={active}
      supplierId={active.find(({ id }) => id === search.fornecedor)?.id}
      products={products.filter(({ kind, archived }) => kind !== 'SERVICE' && !archived)}
      initial={
        suggested?.items.map(({ product, quantity }) => ({ productId: product.id, quantity })) ?? []
      }
    />
  );
}
