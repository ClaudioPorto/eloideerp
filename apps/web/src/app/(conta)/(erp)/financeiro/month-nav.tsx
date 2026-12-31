import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { stepClass } from '../../../../components/ui';
import { addMonths, formatMonth, isMonth } from '../../../../lib/dates';

interface MonthNavProps {
  path: string;
  month: string;
  /** O que mais a tela lê do endereço. */
  query?: Record<string, string>;
}

/** Links para o mês anterior e o seguinte da mesma tela. */
export function MonthNav({ path, month, query }: MonthNavProps) {
  return (
    <nav aria-label="Meses" className="flex flex-wrap gap-2">
      {[-1, 1]
        .map((count) => addMonths(month, count))
        .filter(isMonth)
        .map((target) => (
          <Link
            key={target}
            href={`${path}?${new URLSearchParams({ ...query, mes: target })}`}
            className={stepClass}
          >
            {target < month && <ChevronLeft aria-hidden="true" className="size-4" />}
            {formatMonth(target)}
            {target > month && <ChevronRight aria-hidden="true" className="size-4" />}
          </Link>
        ))}
    </nav>
  );
}
