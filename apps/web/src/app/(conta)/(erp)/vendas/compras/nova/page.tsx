import { ShoppingCart } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../../components/area';
import { PageHeader } from '../../../../../../components/page-header';
import { readFocus } from '../../../../../../lib/offers';
import { replenish, withActiveOffers } from '../../../../../../lib/purchases';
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

/**
 * Com `fornecedor`, começa com o que o sistema sugere comprar dele. Com `produto`, só com esse item,
 * escolhido na comparação dos fornecedores.
 */
async function NewOrder({ company, search }: { company: Company; search: Search }) {
  const [products, contacts, vehicles] = await Promise.all([
    getProducts(company.id),
    getContacts(company.id),
    getVehicles(company.id),
  ]);
  const demand = await readDemand(company.id, products, search);
  const focus = readFocus(search.foco);
  const active = contacts.filter(({ archived }) => !archived);
  const seller = active.find(({ id }) => id === search.fornecedor);
  const bought = products.filter(({ kind, archived }) => kind !== 'SERVICE' && !archived);
  const compared = bought.find(({ id }) => id === search.produto);
  // Comparado e escolhido, o item é sugerido como se este já fosse o fornecedor principal.
  const considered = focus ? withActiveOffers(products, contacts) : products;
  const suggested = replenish(
    seller && compared
      ? considered.map((product) =>
          product.id === compared.id ? { ...product, supplier: seller } : product,
        )
      : considered,
    [...(demand?.needs ?? []), ...partNeeds(vehicles)],
    focus,
  )
    .orders.find(({ supplier }) => (supplier?.id ?? 'nenhum') === search.fornecedor)
    ?.items.map(({ product, quantity }) => ({ productId: product.id, quantity }));
  const only = compared && {
    productId: compared.id,
    quantity: suggested?.find(({ productId }) => productId === compared.id)?.quantity ?? null,
  };
  return (
    <OrderForm
      companyId={company.id}
      contacts={active}
      supplierId={seller?.id}
      products={bought}
      initial={only ? [only] : (suggested ?? [])}
    />
  );
}
