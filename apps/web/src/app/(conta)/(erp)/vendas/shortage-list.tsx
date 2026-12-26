import Link from 'next/link';
import { linkClass } from '../../../../components/ui';
import { formatStock, type Shortage } from '../../../../lib/stock';

interface ShortageListProps {
  items: Shortage[];
  /** Para que falta, na tela de compras: um orçamento ou uma produção. */
  search: Record<string, string>;
}

/** O que falta, com o caminho para cada item e para comprar. */
export function ShortageList({ items, search }: ShortageListProps) {
  return (
    <>
      <ul className="flex flex-col">
        {items.map(({ product, missing }) => (
          <li key={product.id} className="flex flex-wrap items-center justify-between gap-x-4">
            <Link
              href={`/vendas/produtos/${product.id}`}
              className={`${linkClass} inline-flex min-h-11 items-center wrap-anywhere`}
            >
              {product.name}
            </Link>
            <strong>{formatStock(missing, product.unit)}</strong>
          </li>
        ))}
      </ul>
      <Link
        href={`/vendas/compras?${new URLSearchParams(search)}`}
        className={`${linkClass} inline-flex min-h-11 items-center`}
      >
        Comprar o que falta
      </Link>
    </>
  );
}
