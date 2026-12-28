import type { ReactNode } from 'react';

/** Linhas de nome e valor, como em um recibo. */
export function SummaryList({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className="flex flex-col divide-y divide-areia">
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-wrap justify-between gap-x-4 py-2 first:pt-0">
          <dt>{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface TotalBoxProps {
  label: string;
  value: string;
  /** Lê em voz alta quando o valor muda com o que a pessoa digita. */
  live?: boolean;
  tone?: 'action' | 'success';
}

/** O valor que mais importa no resumo, em destaque. */
export const TotalBox = ({ label, value, live = false, tone = 'action' }: TotalBoxProps) => (
  <p
    role={live ? 'status' : undefined}
    className={`flex flex-wrap items-baseline justify-between gap-x-4 rounded-xl px-4 py-3 font-bold wrap-anywhere ${
      tone === 'success' ? 'bg-sucesso-claro text-sucesso' : 'bg-acao-claro text-acao'
    }`}
  >
    <span>{label}:</span> <span className="text-xl">{value}</span>
  </p>
);
