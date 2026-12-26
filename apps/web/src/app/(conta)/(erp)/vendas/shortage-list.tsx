import Link from 'next/link';
import { linkClass } from '../../../../components/ui';
import { formatStock, type Shortage } from '../../../../lib/stock';

/** O que falta, com o caminho para cada item. */
export function ShortageList({ items }: { items: Shortage[] }) {
  return (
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
  );
}
