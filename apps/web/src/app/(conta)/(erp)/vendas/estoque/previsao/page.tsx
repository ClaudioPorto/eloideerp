import { CalendarClock, ClipboardList } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../../components/area';
import { DataTable } from '../../../../../../components/data-table';
import { choicesOf } from '../../../../../../components/filters';
import { PageHeader } from '../../../../../../components/page-header';
import { RowLink } from '../../../../../../components/row-button';
import { daysLeft, FORECAST_DAYS, formatDaysLeft, outlookOf } from '../../../../../../lib/forecast';
import { type Company, getProducts } from '../../../../../../lib/session';
import { formatStock, fromParts, isZero, levelsOf } from '../../../../../../lib/stock';
import { requireWorkspace } from '../../../../../../lib/workspace';

export const metadata: Metadata = { title: 'Previsão de estoque' };

const HOW = { buy: 'Compro', make: 'Faço' };

export default async function ForecastPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader
        icon={CalendarClock}
        title="Previsão de estoque"
        parent={{ href: '/vendas/estoque', label: 'Estoque' }}
      >
        O que vai faltar nos próximos dias, pelo que você vendeu e usou até hoje. Já conta o que
        está a caminho.
      </PageHeader>
      <Area capability="FINANCIAL" feature="STOCK">
        {(company) => <Forecasts key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Forecasts({ company }: { company: Company }) {
  const products = (await getProducts(company.id)).filter(
    ({ stock, forecast, archived }) => stock !== null && forecast && !archived,
  );
  return (
    <DataTable
      label="Previsão de estoque"
      searchLabel="Buscar por produto ou fornecedor"
      title="name"
      columns={[
        { key: 'name', label: 'Produto', sorts: true },
        { key: 'stock', label: 'Quanto tem', numeric: true },
        { key: 'left', label: 'Dá para', sorts: true, numeric: true },
        ...FORECAST_DAYS.map((days) => ({
          key: `in${days}`,
          label: `Falta em ${days} dias`,
          numeric: true,
        })),
        { key: 'ideal', label: 'Estoque ideal', numeric: true },
      ]}
      filters={[
        { key: 'how', label: 'Como repõe', all: 'Todos', options: HOW },
        {
          key: 'supplier',
          label: 'Fornecedor',
          all: 'Todos',
          options: choicesOf(products.map(({ supplier }) => supplier)),
        },
      ]}
      empty="Ainda é cedo para calcular. Informe quanto você tem de cada produto. A previsão aparece quando ele sair em pelo menos três dias diferentes, por venda ou por uso."
      rows={products.map((product) => {
        const { id, name, unit, stock, supplier, recipe } = product;
        return {
          id,
          search: `${name} ${supplier?.name ?? ''}`,
          sort: { name, left: daysLeft(product) },
          filters: { how: [recipe ? 'make' : 'buy'], supplier: supplier ? [supplier.id] : [] },
          cells: {
            name,
            stock: formatStock(stock!, unit),
            left: formatDaysLeft(product),
            ...Object.fromEntries(
              outlookOf(product).map(({ days, missing }) => [
                `in${days}`,
                isZero(missing) ? 'Nada' : formatStock(missing, unit),
              ]),
            ),
            ideal: formatStock(fromParts(levelsOf(product)!.ideal), unit),
          },
          actions: (
            <RowLink
              icon={ClipboardList}
              label="Ver por quê"
              item={name}
              href={`/vendas/produtos/${id}`}
            />
          ),
        };
      })}
    />
  );
}
