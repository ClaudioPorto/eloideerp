import type { ReactNode } from 'react';

interface RankingProps {
  /** Já em ordem, do primeiro ao último. `size` compara os itens pela barra. */
  items: { id: string; name: ReactNode; note?: string; value: string; size: number }[];
}

/** Os primeiros colocados, numerados. */
export function Ranking({ items }: RankingProps) {
  const largest = Math.max(...items.map(({ size }) => size), 0);
  return (
    <ol className="flex flex-col gap-3">
      {items.map(({ id, name, note, value, size }, index) => (
        <li key={id} className="flex items-center gap-3 text-sm">
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primaria-claro font-bold text-primaria"
          >
            {index + 1}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1 wrap-anywhere">
            <div className="flex justify-between gap-3">
              <span className="min-w-0">
                {name}
                {note && <span className="block text-xs">{note}</span>}
              </span>
              <span className="shrink-0 font-semibold">{value}</span>
            </div>
            <div aria-hidden="true" className="h-1.5 rounded-full bg-primaria-claro">
              <div
                className="h-full rounded-full bg-grafico-1"
                style={{ width: `${largest > 0 ? Math.max((size / largest) * 100, 0) : 0}%` }}
              />
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
