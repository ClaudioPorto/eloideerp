import { Package } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../components/area';
import { Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { cardClass } from '../../../../../components/ui';
import { formatReais } from '../../../../../lib/money';
import { type Company, getProducts } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { AddProduct, ProductActions } from './product-forms';

export const metadata: Metadata = { title: 'Produtos e serviços' };

export default async function ProductsPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader
        icon={Package}
        title="Produtos e serviços"
        parent={{ href: '/vendas', label: 'Orçamentos e vendas' }}
      >
        Cadastre o que você vende e escolha da lista ao montar um orçamento.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Products key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Products({ company }: { company: Company }) {
  const products = await getProducts(company.id);
  return (
    <>
      <AddProduct companyId={company.id} />
      {products.length > 0 ? (
        <>
          <p>Mudar o preço aqui vale para os próximos orçamentos. Os já feitos não mudam.</p>
          <ul className="grid gap-4 md:grid-cols-2">
            {products.map((product) => {
              const { id, kind, name, price, archived } = product;
              return (
                <li
                  key={id}
                  className={`${cardClass} flex flex-col gap-2 wrap-anywhere ${archived ? 'border-dashed' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold">
                      {name}
                      {archived && <span className="font-normal"> (arquivado)</span>}
                    </h2>
                    <Chip tone="neutral">{kind === 'PRODUCT' ? 'Produto' : 'Serviço'}</Chip>
                  </div>
                  <p className={price === null ? '' : 'text-xl font-bold'}>
                    {price === null ? 'Preço a cada venda' : formatReais(price)}
                  </p>
                  <ProductActions companyId={company.id} product={product} />
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p>Nada cadastrado ainda. O preço é opcional.</p>
      )}
    </>
  );
}
