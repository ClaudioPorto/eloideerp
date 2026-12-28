import { CircleCheck, Info, Lightbulb, TriangleAlert } from 'lucide-react';
import type { Insight } from '../lib/insights';
import { Panel } from './panel';

const LOOKS = {
  good: { icon: CircleCheck, color: 'text-sucesso' },
  warning: { icon: TriangleAlert, color: 'text-acao' },
  info: { icon: Info, color: 'text-primaria' },
};

interface InsightsProps {
  items: Insight[];
  /** O que dizer enquanto não há o que analisar. */
  empty: string;
}

/** O que os números da tela dizem, em frases. Tudo é calculado do que a pessoa registrou. */
export const Insights = ({ items, empty }: InsightsProps) => (
  <Panel icon={Lightbulb} title="Análise">
    {items.length > 0 ? (
      <ul className="flex flex-col divide-y divide-areia text-sm">
        {items.map(({ tone, text }) => {
          const { icon: Icon, color } = LOOKS[tone];
          return (
            <li key={text} className="flex gap-3 py-2.5 wrap-anywhere first:pt-0 last:pb-0">
              <Icon aria-hidden="true" className={`size-5 shrink-0 ${color}`} />
              <span className="min-w-0">{text}</span>
            </li>
          );
        })}
      </ul>
    ) : (
      <p>{empty}</p>
    )}
  </Panel>
);
