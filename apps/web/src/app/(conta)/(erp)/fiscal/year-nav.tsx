import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { stepClass } from '../../../../components/ui';
import { isYear } from '../../../../lib/dates';

/** Links para o ano anterior e o seguinte da mesma tela. */
export function YearNav({ path, year }: { path: string; year: number }) {
  return (
    <nav aria-label="Anos" className="flex flex-wrap gap-2">
      {[year - 1, year + 1]
        .filter((target) => isYear(String(target)))
        .map((target) => (
          <Link key={target} href={`${path}?ano=${target}`} className={stepClass}>
            {target < year && <ChevronLeft aria-hidden="true" className="size-4" />}
            {target}
            {target > year && <ChevronRight aria-hidden="true" className="size-4" />}
          </Link>
        ))}
    </nav>
  );
}
