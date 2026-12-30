import {
  ArrowDownUp,
  Boxes,
  ChartPie,
  ChefHat,
  ClipboardList,
  Coins,
  PackageSearch,
  ShoppingCart,
  TriangleAlert,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { AmountDonut, DonutChart } from '../../../../../components/donut-chart';
import { choicesOf } from '../../../../../components/filters';
import { Chip } from '../../../../../components/icon-tile';
import { Insights } from '../../../../../components/insights';
import { PageHeader } from '../../../../../components/page-header';
import { Panel } from '../../../../../components/panel';
import { PanelRow } from '../../../../../components/panel-row';
import { RowLink } from '../../../../../components/row-button';
import { Stats } from '../../../../../components/stats';
import { linkClass, secondaryButtonClass } from '../../../../../components/ui';
import { OTHERS } from '../../../../../lib/chart';
import { formatDate, todayInBrazil } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import { monthView } from '../../../../../lib/period';
import { replenish } from '../../../../../lib/purchases';
import {
  type Company,
  getProducts,
  getStockMonth,
  getVehicles,
  type Product,
  type StockMonth,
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
import { describeMovement, originOf, signedStock } from '../../../../../lib/stock-movements';
import {
  stockInsights,
  stockValue,
  totalStockValue,
  valuedProducts,
} from '../../../../../lib/stock-value';
import { trendOf } from '../../../../../lib/trend';
import { formatUnitCost, partNeeds } from '../../../../../lib/vehicles';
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
      <Area capability="FINANCIAL" feature="STOCK">
        {(company) => <Stock key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Stock({ company }: { company: Company }) {
  const view = monthView(todayInBrazil().slice(0, 7));
  const [all, vehicles, movements, before] = await Promise.all([
    getProducts(company.id),
    getVehicles(company.id),
    getStockMonth(company.id, view.to),
    getStockMonth(company.id, view.previous.to),
  ]);
  const products = all.filter(
    ({ kind, tracksStock, archived }) => kind === 'PRODUCT' && tracksStock && !archived,
  );
  const count = (test: (product: Product) => boolean) => products.filter(test).length;
  const missing = count((product) => ['EMPTY', 'MISSING'].includes(situationOf(product)));
  const low = count((product) => situationOf(product) === 'LOW');
  const onOrder = count((product) => !isZero(product.onOrder));
  const moved = movements?.count ?? 0;
  const total = totalStockValue(products);
  const valued = valuedProducts(products);
  return (
    <>
      <Stats
        items={[
          {
            label: 'Produtos cadastrados',
            value: String(products.length),
            note: `${count(({ stock }) => stock !== null)} com estoque informado`,
            icon: Boxes,
            tone: 'neutral',
          },
          {
            label: 'Estoque baixo',
            value: String(missing + low),
            note: `${missing} em falta, ${low} acabando${onOrder > 0 ? `, ${onOrder} a caminho` : ''}`,
            icon: TriangleAlert,
            tone: 'action',
          },
          {
            label: 'Valor em estoque',
            value: formatReais(total),
            note: 'Pelo custo de hoje',
            icon: Coins,
            tone: 'success',
          },
          {
            label: 'Movimentações do mês',
            value: String(moved),
            trend: { ...view, change: trendOf(moved, before?.count, null) },
            icon: ArrowDownUp,
            tone: 'warning',
          },
        ]}
      />
      {products.length > 0 && (
        <PanelRow layout="charts">
          <Panel icon={ChartPie} title="Valor em estoque por produto">
            {valued.length > 0 ? (
              <AmountDonut items={valued} total={total} />
            ) : (
              <p>Informe o custo e o estoque dos produtos para ver onde está o seu dinheiro.</p>
            )}
          </Panel>
          <Panel icon={PackageSearch} title="Como está o estoque">
            <DonutChart
              slices={[
                {
                  id: 'ok',
                  name: SITUATIONS.OK,
                  value: count((item) => situationOf(item) === 'OK'),
                },
                { id: 'missing', name: 'Em falta', value: missing },
                { id: 'low', name: 'Acabando', value: low },
                {
                  id: OTHERS,
                  name: SITUATIONS.NONE,
                  value: count(({ stock }) => stock === null),
                },
              ].map((slice) => ({
                ...slice,
                text: slice.value === 1 ? '1 produto' : `${slice.value} produtos`,
              }))}
              total={String(products.length)}
              label={products.length === 1 ? 'Produto' : 'Produtos'}
            />
          </Panel>
          <Insights
            items={stockInsights(products)}
            empty="A análise aparece quando você informar quanto tem de cada produto."
          />
        </PanelRow>
      )}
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
          { key: 'onOrder', label: 'A caminho', numeric: true, wide: true },
          { key: 'cost', label: 'Custo', numeric: true, wide: true },
          { key: 'value', label: 'Valor total', sorts: true, numeric: true },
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
          const { id, name, unit, stock, onOrder, supplier, costing } = product;
          const value = stockValue(product);
          const levels = levelsOf(product);
          const situation = situationOf(product);
          return {
            id,
            search: `${name} ${supplier?.name ?? ''}`,
            sort: {
              name,
              stock: stock === null ? null : Number(stock),
              value: value === null ? null : Number(value),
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
              cost: costing.unit && formatUnitCost(costing.unit),
              value: value && formatReais(value),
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
      <Movements movements={movements} />
    </>
  );
}

/** Os últimos do mês, de todos os produtos. */
function Movements({ movements }: { movements: StockMonth | null }) {
  if (!movements || movements.count === 0) return null;
  return (
    <Panel icon={ArrowDownUp} title="Movimentações recentes">
      <div className="@container">
        <ul className="grid gap-x-8 @3xl:grid-cols-2">
          {movements.latest.map((movement) => {
            const { id, product, quantity, createdAt } = movement;
            const isOut = quantity.startsWith('-');
            return (
              <li
                key={id}
                className="flex items-center justify-between gap-4 border-b border-areia py-2 wrap-anywhere"
              >
                <div className="min-w-0">
                  <Link
                    href={`/vendas/produtos/${product.id}`}
                    className={`${linkClass} inline-block py-1`}
                  >
                    {product.name}
                  </Link>
                  <p className="text-sm">
                    {originOf(movement)?.label ?? describeMovement(movement, product)},{' '}
                    {formatDate(todayInBrazil(new Date(createdAt)))}
                  </p>
                </div>
                <p className={`shrink-0 font-semibold ${isOut ? 'text-acao' : 'text-sucesso'}`}>
                  {signedStock(quantity, product.unit)}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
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
    <section
      aria-label="Avisos do estoque"
      className={`grid items-start gap-4 ${groups.length > 1 ? 'lg:grid-cols-2' : ''}`}
    >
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
