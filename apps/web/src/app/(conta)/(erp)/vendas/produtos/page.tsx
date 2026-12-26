import { Package } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { cardClass, linkClass, secondaryButtonClass } from '../../../../../components/ui';
import { formatReais } from '../../../../../lib/money';
import { type Company, getContacts, getProducts, type Product } from '../../../../../lib/session';
import { alertText, formatStock, isZero, stockAlert, usersOf } from '../../../../../lib/stock';
import { UNITS } from '../../../../../lib/units';
import { requireWorkspace } from '../../../../../lib/workspace';
import { AddProduct, ProductActions } from './product-forms';

export const metadata: Metadata = { title: 'Produtos e estoque' };

export default async function ProductsPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader
        icon={Package}
        title="Produtos e estoque"
        parent={{ href: '/vendas', label: 'Orçamentos e vendas' }}
      >
        Cadastre produtos e serviços, os que você vende e os que só usa. O estoque baixa sozinho
        quando você produz ou vende.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Products key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Products({ company }: { company: Company }) {
  const [products, allContacts] = await Promise.all([
    getProducts(company.id),
    getContacts(company.id),
  ]);
  const contacts = allContacts.filter(({ archived }) => !archived);
  const sold = products.filter(({ forSale }) => forSale);
  const used = products.filter(({ forSale }) => !forSale);
  return (
    <>
      <AddProduct companyId={company.id} contacts={contacts} />
      <Alerts products={products} />
      {products.length === 0 && <p>Nada cadastrado ainda. O preço é opcional.</p>}
      {sold.length > 0 && (
        <Group
          id="vende"
          title="O que você vende"
          companyId={company.id}
          all={products}
          products={sold}
        >
          Mudar o preço aqui vale para os próximos orçamentos. Os já feitos não mudam.
        </Group>
      )}
      {used.length > 0 && (
        <Group
          id="usa"
          title="O que você só usa"
          companyId={company.id}
          all={products}
          products={used}
        >
          Não aparece nos orçamentos.
        </Group>
      )}
    </>
  );
}

/** O que acabou, está acabando ou falta, separado pelo que a pessoa precisa fazer. */
function Alerts({ products }: { products: Product[] }) {
  const alerts = products.flatMap((product) => {
    const alert = stockAlert(product);
    return alert ? [{ product, text: alertText(alert, product) }] : [];
  });
  if (alerts.length === 0) return null;
  const groups = [
    { title: 'O que comprar', items: alerts.filter(({ product }) => !product.recipe) },
    { title: 'O que fazer', items: alerts.filter(({ product }) => product.recipe) },
  ].filter(({ items }) => items.length > 0);
  return (
    <section
      aria-label="Avisos do estoque"
      className="grid gap-6 rounded-2xl bg-alerta-claro p-5 md:grid-cols-2"
    >
      {groups.map(({ title, items }) => (
        <div key={title} className="flex min-w-0 flex-col gap-1">
          <h2 className="text-lg font-semibold">{title}</h2>
          <ul>
            {items.map(({ product, text }) => (
              <li
                key={product.id}
                className="flex flex-wrap items-center justify-between gap-x-4 wrap-anywhere"
              >
                <Link
                  href={`/vendas/produtos/${product.id}`}
                  className={`${linkClass} inline-flex min-h-11 items-center`}
                >
                  {product.name}
                </Link>
                <span className="font-medium">
                  {text}
                  {onWay(product)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <Link
        href="/vendas/compras"
        className={`${secondaryButtonClass} justify-self-start md:col-span-2`}
      >
        Ver pedidos de compra
      </Link>
    </section>
  );
}

/** ", 5 kg a caminho" se há pedido ao fornecedor. */
const onWay = ({ onOrder, unit }: Product) =>
  isZero(onOrder) ? '' : `, ${formatStock(onOrder, unit)} a caminho`;

interface GroupProps {
  id: string;
  title: string;
  companyId: string;
  /** Todos os cadastros, para saber quem é insumo de quem. */
  all: Product[];
  products: Product[];
  children: string;
}

function Group({ id, title, companyId, all, products, children }: GroupProps) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      <p>{children}</p>
      <ul className="grid gap-4 md:grid-cols-2">
        {products.map((product) => (
          <ProductItem
            key={product.id}
            companyId={companyId}
            product={product}
            isSupply={usersOf(all, product.id).length > 0}
          />
        ))}
      </ul>
    </section>
  );
}

interface ProductItemProps {
  companyId: string;
  product: Product;
  /** Se está na ficha técnica de outro. */
  isSupply: boolean;
}

function ProductItem({ companyId, product, isSupply }: ProductItemProps) {
  const { id, kind, forSale, name, price, unit, stock, supplier, suppliers, archived } = product;
  const alert = stockAlert(product);
  const details = kind === 'SERVICE' ? 'Ficha técnica' : 'Estoque, ficha técnica e fornecedores';
  return (
    <li
      className={`${cardClass} flex flex-col gap-2 wrap-anywhere ${archived ? 'border-dashed' : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">
          {name}
          {archived && <span className="font-normal"> (arquivado)</span>}
        </h3>
        <div className="flex flex-wrap gap-2">
          {alert && <Chip tone="warning">{alertText(alert, product)}</Chip>}
          <Chip tone="neutral">{kind === 'PRODUCT' ? 'Produto' : 'Serviço'}</Chip>
          {isSupply && <Chip tone="neutral">Insumo</Chip>}
        </div>
      </div>
      {forSale && (
        <p className={price === null ? '' : 'text-xl font-bold'}>
          {price === null ? 'Preço a cada venda' : formatReais(price)}
          {price !== null && unit !== 'UNIT' && (
            <span className="text-base font-normal"> por {UNITS[unit].label}</span>
          )}
        </p>
      )}
      {kind !== 'SERVICE' && (
        <>
          <p>
            {stock === null ? 'Estoque não informado' : `Estoque: ${formatStock(stock, unit)}`}
            {onWay(product)}
          </p>
          {supplier && (
            <p className="text-sm">
              Fornecedor: {supplier.name}
              {suppliers.length > 1 &&
                ` e mais ${suppliers.length - 1 === 1 ? 'um' : suppliers.length - 1}`}
            </p>
          )}
        </>
      )}
      <Link
        href={`/vendas/produtos/${id}`}
        aria-label={`${details} de ${name}`}
        className={`${linkClass} inline-flex min-h-11 items-center self-start`}
      >
        {details}
      </Link>
      <ProductActions companyId={companyId} product={product} />
    </li>
  );
}
