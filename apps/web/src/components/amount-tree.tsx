'use client';

import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { formatReais } from '../lib/money';
import type { ResultItem } from '../lib/result';
import { shareOf } from '../lib/table';
import { cardClass, cardTitleClass, linkClass } from './ui';

interface AmountTreeProps {
  title: string;
  /** Do maior para o menor. */
  items: ResultItem[];
  /** Base das porcentagens. */
  total: string;
}

/** Total de cada categoria principal. Abrir uma mostra o que está dentro dela. */
export function AmountTree({ title, items, total }: AmountTreeProps) {
  const [open, setOpen] = useState<string[]>([]);
  const groups = groupsOf(items);
  const allOpen = groups.every((id) => open.includes(id));
  return (
    <div className={`${cardClass} flex flex-col gap-4`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h3 className={cardTitleClass}>{title}</h3>
        {groups.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen(allOpen ? [] : groups)}
            className={`${linkClass} min-h-11 text-sm`}
          >
            {allOpen ? 'Mostrar só os totais' : 'Mostrar as subcategorias'}
          </button>
        )}
      </div>
      <Level
        items={items}
        total={Number(total)}
        largest={Number(items[0]?.amount ?? 0)}
        open={open}
        onToggle={(id) =>
          setOpen(open.includes(id) ? open.filter((item) => item !== id) : [...open, id])
        }
      />
    </div>
  );
}

const groupsOf = (items: ResultItem[]): string[] =>
  items.flatMap(({ id, children }) => (children.length > 0 ? [id, ...groupsOf(children)] : []));

interface LevelProps {
  items: ResultItem[];
  // Os números só definem a porcentagem e a barra; o valor exibido vem do texto da API.
  total: number;
  largest: number;
  open: string[];
  onToggle: (id: string) => void;
}

function Level({ items, ...rest }: LevelProps) {
  const { total, largest, open, onToggle } = rest;
  return (
    <ul className="flex flex-col gap-3">
      {items.map(({ id, name, amount, children }) => {
        const isOpen = open.includes(id);
        const Chevron = isOpen ? ChevronDown : ChevronRight;
        return (
          <li key={id} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-4 wrap-anywhere">
                {children.length > 0 ? (
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => onToggle(id)}
                    className="-ml-1 flex min-h-11 min-w-0 items-center gap-1 text-left font-medium hover:underline"
                  >
                    <Chevron aria-hidden="true" className="size-5 shrink-0 text-primaria" />
                    {name}
                  </button>
                ) : (
                  <span className="min-w-0">{name}</span>
                )}
                <span className="shrink-0 text-right">
                  <span className="font-semibold">{formatReais(amount)}</span>{' '}
                  <span className="inline-block min-w-14 text-sm">
                    {shareOf(Number(amount), total)}
                  </span>
                </span>
              </div>
              <div aria-hidden="true" className="h-2 rounded-r bg-primaria-claro">
                <div
                  className="h-full rounded-r bg-primaria"
                  style={{
                    width: `${largest > 0 ? Math.max((Number(amount) / largest) * 100, 0) : 0}%`,
                  }}
                />
              </div>
            </div>
            {isOpen && (
              <div className="border-l-2 border-areia pl-4">
                <Level items={children} {...rest} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
