import { formatReais } from '../lib/money';
import { shareOf } from '../lib/table';

interface AmountBarsProps {
  items: { id: string; name: string; amount: string }[];
  /** Quantos itens mostrar, a partir do maior. */
  max?: number;
}

/** Do maior para o menor, comparados pelo comprimento da barra. A cor não diz nada além do que está escrito. */
export function AmountBars({ items, max }: AmountBarsProps) {
  // O número só define a ordem e o tamanho da barra; o valor exibido vem do texto da API.
  const sorted = items.toSorted((a, b) => Number(b.amount) - Number(a.amount)).slice(0, max);
  const total = items.reduce((sum, { amount }) => sum + Number(amount), 0);
  const largest = Number(sorted[0]?.amount ?? 0);
  return (
    <dl className="flex flex-col gap-3">
      {sorted.map(({ id, name, amount }) => (
        <div key={id} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 wrap-anywhere">
          <dt>{name}</dt>
          <dd className="font-semibold">
            {formatReais(amount)}{' '}
            <span className="inline-block min-w-12 text-right text-sm font-normal">
              {shareOf(Number(amount), total)}
            </span>
          </dd>
          <dd aria-hidden="true" className="col-span-2 h-2 rounded-r bg-primaria-claro">
            <div
              className="h-full rounded-r bg-primaria"
              style={{
                width: `${largest > 0 ? Math.max((Number(amount) / largest) * 100, 0) : 0}%`,
              }}
            />
          </dd>
        </div>
      ))}
    </dl>
  );
}
