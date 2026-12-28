import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cardClass, cardTitleClass } from './ui';

interface SideListProps {
  title: string;
  icon: LucideIcon;
  /** O que dizer quando não há nada. */
  empty: string;
  items: { id: string; content: ReactNode }[];
}

/** Lista curta ao lado da principal, como a dos próximos atendimentos. */
export function SideList({ title, icon: Icon, empty, items }: SideListProps) {
  return (
    <section aria-label={title} className={`${cardClass} flex flex-col gap-2`}>
      <h2 className={`${cardTitleClass} flex items-center gap-2`}>
        <Icon aria-hidden="true" className="size-5 shrink-0 text-acao" />
        {title}
      </h2>
      {items.length > 0 ? (
        <ul className="flex flex-col divide-y divide-areia">
          {items.map(({ id, content }) => (
            <li key={id} className="py-2 last:pb-0">
              {content}
            </li>
          ))}
        </ul>
      ) : (
        <p>{empty}</p>
      )}
    </section>
  );
}
