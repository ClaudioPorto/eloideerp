import {
  ChefHat,
  CircleCheck,
  ClipboardList,
  PackageSearch,
  ShoppingCart,
  TriangleAlert,
  Truck,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { choicesOf } from '../../../../../components/filters';
import { Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { Panel } from '../../../../../components/panel';
import { RowLink } from '../../../../../components/row-button';
import { Stats } from '../../../../../components/stats';
import { linkClass, secondaryButtonClass } from '../../../../../components/ui';
import { replenish } from '../../../../../lib/purchases';
import {
  type Company,
  getProducts,
  getVehicles,
  type Product,
  type Vehicle,
} from '../../../../../lib/session';
import {
  alertText,
  formatStock,
  fromParts,
  isZero,
  levelsOf,
  onWay,
  type StockAlert,
  stockAlert,
} from '../../../../../lib/stock';
import { partNeeds } from '../../../../../lib/vehicles';
import { requireWorkspace } from '../../../../../lib/workspace';

export const metadata: Metadata = { title: 'Estoque' };

const SITUATIONS = {
  EMPTY: 'Acabou',
  LOW: 'Está acabando',
  MISSING: 'Falta',
  OK: 'Em dia',
  NONE: 'Sem controle',
};

const situationOf = (product: Product): keyof typeof SITUATIONS =>
  stockAlert(product) ?? (product.stock === null ? 'NONE' : 'OK');

export default async function StockPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader
        icon={PackageSearch}
        title="Estoque"
        actions={
          <>
            <Link href="/vendas/compras" className={secondaryButtonClass}>
              Ver pedidos de compra
            </Link>
            <Link href="/vendas/estoque/previsao" className={secondaryButtonClass}>
              Ver a previsão
            </Link>
          </>
        }
      >
        Quanto você tem de cada produto. O estoque baixa sozinho quando você produz ou vende, e o
        sistema calcula quando repor.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Stock key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Stock({ company }: { company: Company }) {
  const [all, vehicles] = await Promise.all([getProducts(company.id), getVehicles(company.id)]);
  const products = all.filter(
    ({ kind, tracksStock, archived }) => kind === 'PRODUCT' && tracksStock && !archived,
  );
  const count = (test: (product: Product) => boolean) => String(products.filter(test).length);
  return (
    <>
      <Stats
        items={[
          {
            label: 'Produtos com estoque',
            value: count(({ stock }) => stock !== null),
            icon: PackageSearch,
            tone: 'neutral',
          },
          {
            label: 'Em dia',
            value: count((product) => situationOf(product) === 'OK'),
            icon: CircleCheck,
            tone: 'success',
          },
          {
            label: 'Acabando ou em falta',
            value: count((product) => stockAlert(product) !== null),
            icon: TriangleAlert,
            tone: 'warning',
          },
          {
            label: 'A caminho',
            value: count(({ onOrder }) => !isZero(onOrder)),
            icon: Truck,
            tone: 'neutral',
          },
        ]}
      />
      <Alerts products={products} vehicles={vehicles} />
      <DataTable
        label="Estoque"
        searchLabel="Buscar por produto ou fornecedor"
        title="name"
        columns={[
          { key: 'name', label: 'Produto', sorts: true },
          { key: 'stock', label: 'Quanto tem', sorts: true, numeric: true },
          { key: 'reorderAt', label: 'Avisar em', numeric: true },
          { key: 'ideal', label: 'Ideal', numeric: true, wide: true },
          { key: 'onOrder', label: 'A caminho', numeric: true },
          { key: 'supplier', label: 'Fornecedor', sorts: true, wide: true },
          { key: 'situation', label: 'Situação', sorts: true },
        ]}
        filters={[
          { key: 'situation', label: 'Situação', all: 'Todas', options: SITUATIONS },
          {
            key: 'supplier',
            label: 'Fornecedor',
            all: 'Todos',
            options: choicesOf(products.map(({ supplier }) => supplier)),
          },
        ]}
        empty={
          <p>
            Nenhum produto ainda. Comece por{' '}
            <Link href="/vendas/produtos" className={linkClass}>
              Produtos e serviços
            </Link>
            .
          </p>
        }
        rows={products.map((product) => {
          const { id, name, unit, stock, onOrder, supplier } = product;
          const levels = levelsOf(product);
          const situation = situationOf(product);
          return {
            id,
            search: `${name} ${supplier?.name ?? ''}`,
            sort: {
              name,
              stock: stock === null ? null : Number(stock),
              supplier: supplier?.name ?? null,
              situation: SITUATIONS[situation],
            },
            filters: { situation: [situation], supplier: supplier ? [supplier.id] : [] },
            cells: {
              name,
              stock: stock === null ? null : formatStock(stock, unit),
              reorderAt: levels && formatStock(fromParts(levels.reorderAt), unit),
              ideal: levels && formatStock(fromParts(levels.ideal), unit),
              onOrder: isZero(onOrder) ? null : formatStock(onOrder, unit),
              supplier: supplier?.name ?? null,
              situation: (
                <Chip
                  dot
                  tone={
                    situation === 'OK'
                      ? 'success'
                      : situation === 'NONE'
                        ? 'neutral'
                        : situation === 'LOW'
                          ? 'warning'
                          : 'action'
                  }
                >
                  {SITUATIONS[situation]}
                </Chip>
              ),
            },
            actions: (
              <RowLink
                icon={ClipboardList}
                label="Atualizar estoque"
                item={`de ${name}`}
                href={`/vendas/produtos/${id}`}
              />
            ),
          };
        })}
      />
    </>
  );
}

interface Alert {
  product: Product;
  alert: StockAlert | null;
  /** Quanto comprar ou fazer. */
  suggestion: string | null;
}

/** O que precisa ser reposto, separado pelo que a pessoa precisa fazer. */
function Alerts({ products, vehicles }: { products: Product[]; vehicles: Vehicle[] }) {
  const { orders, productions } = replenish(products, partNeeds(vehicles));
  const suggestions = new Map(
    [...orders.flatMap(({ items }) => items), ...productions].map(({ product, quantity }) => [
      product.id,
      quantity,
    ]),
  );
  const alerts = products.flatMap((product): Alert[] => {
    const alert = stockAlert(product);
    if (!alert && !suggestions.has(product.id)) return [];
    return [{ product, alert, suggestion: suggestions.get(product.id) ?? null }];
  });
  if (alerts.length === 0) return null;
  const groups = [
    {
      title: 'O que comprar',
      icon: ShoppingCart,
      items: alerts.filter(({ product }) => !product.recipe),
    },
    { title: 'O que fazer', icon: ChefHat, items: alerts.filter(({ product }) => product.recipe) },
  ].filter(({ items }) => items.length > 0);
  return (
    <section aria-label="Avisos do estoque" className="grid items-start gap-4 lg:grid-cols-2">
      {groups.map(({ title, icon, items }) => (
        <Panel key={title} icon={icon} title={title}>
          <ul className="flex flex-col divide-y divide-alerta/20">
            {items.map(({ product, alert, suggestion }) => (
              <li
                key={product.id}
                className="flex flex-wrap items-center justify-between gap-x-4 py-1 wrap-anywhere first:pt-0 last:pb-0"
              >
                <Link
                  href={`/vendas/produtos/${product.id}`}
                  className={`${linkClass} inline-flex min-h-11 items-center`}
                >
                  {product.name}
                </Link>
                <span className="flex flex-wrap gap-x-3">
                  {alert && (
                    <span className="font-medium">
                      {alertText(alert, product)}
                      {onWay(product)}
                    </span>
                  )}
                  {suggestion && (
                    <span>
                      {product.recipe ? 'Fazer' : 'Comprar'} {formatStock(suggestion, product.unit)}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      ))}
    </section>
  );
}
