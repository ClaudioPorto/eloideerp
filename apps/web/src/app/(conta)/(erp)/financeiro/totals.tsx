import { formatReais } from '../../../../lib/money';

/** Totais lado a lado, com valores no formato da API. */
export function Totals({ items }: { items: Record<string, string> }) {
  return (
    <dl className="grid grid-cols-2 gap-4 rounded-lg bg-areia p-4 wrap-anywhere">
      {Object.entries(items).map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm">{label}</dt>
          <dd className="font-semibold">{formatReais(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
