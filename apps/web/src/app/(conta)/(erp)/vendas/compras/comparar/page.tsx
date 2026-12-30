import { BadgeDollarSign, Scale, Star, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../../components/area';
import { DataTable, type Row } from '../../../../../../components/data-table';
import { PageHeader } from '../../../../../../components/page-header';
import { Quality } from '../../../../../../components/quality';
import { Stats } from '../../../../../../components/stats';
import { linkClass, rowActionClass } from '../../../../../../components/ui';
import { formatReais } from '../../../../../../lib/money';
import { formatUnitPrice } from '../../../../../../lib/offers';
import {
  bestOffer,
  extraPrice,
  type Offer,
  offerOf,
  withActiveOffers,
} from '../../../../../../lib/purchases';
import {
  type Company,
  getContacts,
  getProducts,
  type Product,
} from '../../../../../../lib/session';
import { UNITS } from '../../../../../../lib/units';
import { requireWorkspace } from '../../../../../../lib/workspace';

export const metadata: Metadata = { title: 'Comparar fornecedores' };

export default async function CompareSuppliersPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader
        icon={Scale}
        title="Comparar fornecedores"
        parent={{ href: '/vendas/compras', label: 'Compras' }}
      >
        Veja quem vende cada item mais barato e quem tem a melhor qualidade. O preço é sempre por
        unidade do estoque, e o frete fica à parte.
      </PageHeader>
      <Area capability="FINANCIAL" feature="STOCK">
        {(company) => <Comparison key={company.id} company={company} />}
      </Area>
    </>
  );
}

const SITUATIONS = {
  cheaper: 'Dá para pagar menos',
  single: 'Só um fornecedor',
  unrated: 'Falta nota de qualidade',
  unpriced: 'Falta preço',
};
type Situation = keyof typeof SITUATIONS;

interface Compared {
  product: Product;
  main: Offer | undefined;
  cheapest: Offer | null;
  finest: Offer | null;
  /** Quanto o principal cobra a mais que o mais barato. */
  saving: string | null;
  situations: Situation[];
}

function compare(product: Product): Compared {
  const { suppliers, supplier } = product;
  const main = offerOf(product, supplier?.id);
  const cheapest = bestOffer(suppliers, 'PRICE');
  const saving = main && cheapest ? extraPrice(main, cheapest) : null;
  const holds: Record<Situation, boolean> = {
    cheaper: saving !== null,
    single: suppliers.length === 1,
    unrated: suppliers.some(({ quality }) => quality === null),
    unpriced: suppliers.some(({ price }) => price === null),
  };
  return {
    ...{ product, main, cheapest, saving },
    finest: bestOffer(suppliers, 'QUALITY'),
    situations: (Object.keys(SITUATIONS) as Situation[]).filter((key) => holds[key]),
  };
}

async function Comparison({ company }: { company: Company }) {
  const [products, contacts] = await Promise.all([
    getProducts(company.id),
    getContacts(company.id),
  ]);
  const compared = withActiveOffers(products, contacts)
    .filter(
      ({ kind, archived, recipe, suppliers }) =>
        kind === 'PRODUCT' && !archived && !recipe && suppliers.length > 0,
    )
    .map(compare);
  const count = (situation: Situation) =>
    compared.filter(({ situations }) => situations.includes(situation)).length;
  return (
    <>
      {compared.length > 0 && (
        <Stats
          items={[
            {
              label: 'Com mais de um fornecedor',
              value: `${compared.length - count('single')} de ${compared.length}`,
              icon: Users,
              tone: 'neutral',
            },
            {
              label: 'Dá para pagar menos',
              value: `${count('cheaper')}`,
              note: 'O principal não é o mais barato',
              icon: BadgeDollarSign,
              tone: 'success',
            },
            {
              label: 'Falta nota de qualidade',
              value: `${count('unrated')}`,
              note: 'Sem a nota, só dá para comparar o preço',
              icon: Star,
              tone: 'warning',
            },
          ]}
        />
      )}
      <DataTable
        label="Comparação de fornecedores"
        searchLabel="Buscar por produto ou fornecedor"
        title="product"
        columns={[
          { key: 'product', label: 'Produto', sorts: true },
          { key: 'cheapest', label: 'Mais barato' },
          { key: 'finest', label: 'Melhor qualidade', sorts: true },
          { key: 'main', label: 'Principal hoje', sorts: true },
        ]}
        filters={[{ key: 'situation', label: 'Situação', all: 'Todas', options: SITUATIONS }]}
        empty={
          <>
            Nenhum item tem fornecedor ainda. Abra o item em{' '}
            <Link href="/vendas/produtos" className={linkClass}>
              Produtos e serviços
            </Link>{' '}
            e toque em “Adicionar fornecedor”.
          </>
        }
        rows={compared.map(toRow)}
      />
    </>
  );
}

function toRow({ product, main, cheapest, finest, saving, situations }: Compared): Row {
  const { id, name, unit, suppliers } = product;
  const href = `/vendas/produtos/${id}#fornecedores`;
  const finestExtra = finest && cheapest && extraPrice(finest, cheapest);
  const more = (extra: string) => `${formatReais(extra)} a mais por ${UNITS[unit].label}`;
  return {
    id,
    search: `${name} ${suppliers.map((offer) => offer.name).join(' ')}`,
    sort: {
      product: name,
      finest: finest?.quality ?? null,
      main: main?.name ?? null,
    },
    filters: { situation: situations },
    cells: {
      product: (
        <Link href={href} className={`${linkClass} inline-block py-1.5`}>
          {name}
        </Link>
      ),
      cheapest: cheapest && (
        <Cell name={cheapest.name}>
          <strong>{formatUnitPrice(cheapest, unit)}</strong>
          {cheapest.quality && <Quality value={cheapest.quality} />}
        </Cell>
      ),
      finest: finest?.quality ? (
        <Cell name={finest.name}>
          <Quality value={finest.quality} />
          {finest === cheapest ? 'Também é o mais barato' : finestExtra && more(finestExtra)}
        </Cell>
      ) : null,
      main: main && (
        <Cell name={main.name}>
          {main === cheapest
            ? suppliers.length > 1 && 'É o mais barato'
            : saving && <span className="font-medium text-acao">{more(saving)}</span>}
        </Cell>
      ),
    },
    actions: (
      <Link href={href} aria-label={`Comparar ${name}`} className={rowActionClass}>
        Comparar
      </Link>
    ),
  };
}

const Cell = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <span className="flex flex-col items-end gap-0.5 *:justify-end @4xl:items-start @4xl:*:justify-start">
    <span className="font-medium">{name}</span>
    {children}
  </span>
);
