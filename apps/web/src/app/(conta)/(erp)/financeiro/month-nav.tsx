import Link from 'next/link';
import { linkClass } from '../../../../components/ui';
import { addMonths, formatMonth, isMonth } from '../../../../lib/dates';

/** Links para o mês anterior e o seguinte da mesma tela. */
export function MonthNav({ path, month }: { path: string; month: string }) {
  return (
    <nav aria-label="Meses" className="flex flex-wrap gap-x-6 gap-y-2">
      {[-1, 1]
        .map((count) => addMonths(month, count))
        .filter(isMonth)
        .map((target) => (
          <Link key={target} href={`${path}?mes=${target}`} className={linkClass}>
            {formatMonth(target)}
          </Link>
        ))}
    </nav>
  );
}
