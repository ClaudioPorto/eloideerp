import { ClipboardList, Clock, Package, ShoppingCart, Wrench } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { STATUS_FILTER, statusOf } from '../../../../../components/filters';
import { ActiveChip, Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { RowLink } from '../../../../../components/row-button';
import { Stats } from '../../../../../components/stats';
import { formatDate, todayInBrazil } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import { type Company, getContacts, getProducts, type Product } from '../../../../../lib/session';
import { formatStock } from '../../../../../lib/stock';
import { codesOf, shareOf } from '../../../../../lib/table';
import { UNITS } from '../../../../../lib/units';
import { requireWorkspace } from '../../../../../lib/workspace';
import { AddProduct, ProductActions } from './product-forms';

export const metadata: Metadata = { title: 'Produtos e serviços' };

const KINDS: Record<Product['kind'], string> = { PRODUCT: 'Produto', SERVICE: 'Serviço' };

export default async function ProductsPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader icon={Package} title="Produtos e serviços" parent={{ label: 'Cadastros' }}>
        Os que você vende e os que só usa. Mudar o preço vale para os próximos orçamentos, e os já
        feitos não mudam.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Products key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Products({ company }: { company: Company }) {
  const [products, contacts] = await Promise.all([
    getProducts(company.id),
    getContacts(company.id),
  ]);
  const codes = codesOf(products);
  // Quem está na ficha técnica de outro.
  const supplies = new Set(
    products.flatMap(({ recipe }) => recipe?.items.map(({ productId }) => productId) ?? []),
  );
  const count = (test: (product: Product) => boolean) => products.filter(test).length;
  const sold = count(({ forSale }) => forSale);
  return (
    <>
      <Stats
        items={[
          {
            label: 'Total de cadastros',
            value: String(products.length),
            icon: Package,
            tone: 'neutral',
          },
          {
            label: 'Você vende',
            value: String(sold),
            share: shareOf(sold, products.length),
            icon: ShoppingCart,
            tone: 'success',
          },
          {
            label: 'Serviços',
            value: String(count(({ kind }) => kind === 'SERVICE')),
            icon: Wrench,
            tone: 'neutral',
          },
          {
            label: 'Inativos',
            value: String(count(({ archived }) => archived)),
            icon: Clock,
            tone: 'warning',
          },
        ]}
      />
      <DataTable
        label="Produtos e serviços"
        searchLabel="Buscar por nome, código ou fornecedor"
        title="name"
        columns={[
          { key: 'code', label: 'Código', sorts: true },
          { key: 'name', label: 'Nome', sorts: true },
          { key: 'kind', label: 'Tipo', sorts: true },
          { key: 'price', label: 'Preço', sorts: true, numeric: true },
          { key: 'stock', label: 'Estoque', numeric: true },
          { key: 'supplier', label: 'Fornecedor', sorts: true, wide: true },
          { key: 'status', label: 'Status' },
          { key: 'createdAt', label: 'Cadastro', sorts: true, wide: true },
        ]}
        filters={[
          { key: 'kind', label: 'Tipo', all: 'Todos', options: KINDS },
          {
            key: 'use',
            label: 'Uso',
            all: 'Todos',
            options: { vende: 'O que você vende', usa: 'O que você só usa', insumo: 'Insumos' },
          },
          STATUS_FILTER,
        ]}
        action={
          <AddProduct
            companyId={company.id}
            contacts={contacts.filter(({ archived }) => !archived)}
          />
        }
        empty="Nada cadastrado ainda. O preço é opcional."
        rows={products.map((product) => {
          const { id, kind, forSale, name, price, stock, unit, supplier, suppliers } = product;
          const code = codes.get(id)!;
          const isSupply = supplies.has(id);
          return {
            id,
            search: [code, name, KINDS[kind], ...suppliers.map(({ name }) => name)].join(' '),
            sort: {
              code,
              name,
              kind: KINDS[kind],
              price: forSale && price !== null ? Number(price) : null,
              supplier: supplier?.name ?? null,
              createdAt: product.createdAt,
            },
            filters: {
              kind: [kind],
              use: [forSale ? 'vende' : 'usa', ...(isSupply ? ['insumo'] : [])],
              status: statusOf(product),
            },
            cells: {
              code: <Chip tone="neutral">{code}</Chip>,
              name,
              kind: (
                <span className="inline-flex flex-wrap justify-end gap-1">
                  <Chip tone="neutral">{KINDS[kind]}</Chip>
                  {isSupply && <Chip tone="warning">Insumo</Chip>}
                </span>
              ),
              price: priceText(product),
              stock:
                kind === 'SERVICE'
                  ? null
                  : stock === null
                    ? 'Sem controle'
                    : formatStock(stock, unit),
              supplier:
                supplier &&
                `${supplier.name}${suppliers.length > 1 ? ` e mais ${suppliers.length - 1}` : ''}`,
              status: <ActiveChip archived={product.archived} />,
              createdAt: formatDate(todayInBrazil(new Date(product.createdAt))),
            },
            actions: (
              <>
                <RowLink
                  icon={ClipboardList}
                  label={
                    kind === 'SERVICE' ? 'Ficha técnica' : 'Estoque, ficha técnica e fornecedores'
                  }
                  item={`de ${name}`}
                  href={`/vendas/produtos/${id}`}
                />
                <ProductActions companyId={company.id} product={product} />
              </>
            ),
          };
        })}
      />
    </>
  );
}

function priceText({ forSale, price, unit }: Product): string {
  if (!forSale) return 'Não vende';
  if (price === null) return 'A cada venda';
  return `${formatReais(price)}${unit === 'UNIT' ? '' : ` por ${UNITS[unit].label}`}`;
}
