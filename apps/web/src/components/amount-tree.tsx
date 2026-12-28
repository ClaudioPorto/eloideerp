'use client';

import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { formatReais } from '../lib/money';
import type { ResultItem } from '../lib/result';
import { shareOf } from '../lib/table';
import { sliceColor } from './donut-chart';
import { linkClass } from './ui';

interface AmountTreeProps {
  /** Do maior para o menor. */
  items: ResultItem[];
  /** Base das porcentagens. */
  total: string;
}

/** Legenda da rosca ao lado: o total de cada categoria principal. Abrir uma mostra o que há nela. */
export function AmountTree({ items, total }: AmountTreeProps) {
  const [open, setOpen] = useState<string[]>([]);
  const groups = groupsOf(items);
  const allOpen = groups.every((id) => open.includes(id));
  return (
    <div className="flex flex-col gap-2">
      {groups.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen(allOpen ? [] : groups)}
          className={`${linkClass} min-h-11 self-start text-sm`}
        >
          {allOpen ? 'Mostrar só os totais' : 'Mostrar as subcategorias'}
        </button>
      )}
      <Level
        items={items}
        total={Number(total)}
        isMain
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
  /** As principais levam a cor da sua fatia. */
  isMain?: boolean;
  /** Só define a porcentagem; o valor exibido vem do texto da API. */
  total: number;
  open: string[];
  onToggle: (id: string) => void;
}

function Level({ items, isMain = false, ...rest }: LevelProps) {
  const { total, open, onToggle } = rest;
  return (
    <ul className="flex flex-col divide-y divide-areia text-sm">
      {items.map(({ id, name, amount, children }, index) => {
        const isOpen = open.includes(id);
        const Chevron = isOpen ? ChevronDown : ChevronRight;
        return (
          <li key={id} className="flex flex-col">
            <div className="flex min-h-11 items-center gap-2.5 wrap-anywhere">
              {isMain && (
                <span
                  aria-hidden="true"
                  className={`size-3 shrink-0 rounded-full ${sliceColor(id, index).fill}`}
                />
              )}
              {children.length > 0 ? (
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => onToggle(id)}
                  className="-ml-1 flex min-h-11 min-w-0 flex-1 items-center gap-1 text-left font-medium hover:underline"
                >
                  <Chevron aria-hidden="true" className="size-5 shrink-0 text-primaria" />
                  {name}
                </button>
              ) : (
                <span className="min-w-0 flex-1">{name}</span>
              )}
              <span className="shrink-0 text-right">
                <span className="font-semibold">{formatReais(amount)}</span>{' '}
                <span className="inline-block min-w-14">{shareOf(Number(amount), total)}</span>
              </span>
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
