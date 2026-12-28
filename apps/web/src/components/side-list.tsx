import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Panel } from './panel';

interface SideListProps {
  title: string;
  icon: LucideIcon;
  /** O que dizer quando não há nada. */
  empty: string;
  items: { id: string; content: ReactNode }[];
}

/** Painel com uma lista curta, como a dos próximos atendimentos. */
export const SideList = ({ title, icon, empty, items }: SideListProps) => (
  <Panel icon={icon} title={title}>
    {items.length > 0 ? (
      <ul className="flex flex-col divide-y divide-areia">
        {items.map(({ id, content }) => (
          <li key={id} className="py-2.5 first:pt-0 last:pb-0">
            {content}
          </li>
        ))}
      </ul>
    ) : (
      <p>{empty}</p>
    )}
  </Panel>
);
