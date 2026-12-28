import { Star } from 'lucide-react';
import { QUALITIES } from '../lib/offers';

/** Nota de 1 a 5, em estrelas e por extenso. */
export function Quality({ value }: { value: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <span aria-hidden="true" className="flex">
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            className={`size-4 ${star <= value ? 'fill-destaque text-destaque' : 'text-primaria/50'}`}
            strokeWidth={1.75}
          />
        ))}
      </span>
      <span className="sr-only">Qualidade: </span>
      {QUALITIES[value]}
    </span>
  );
}
