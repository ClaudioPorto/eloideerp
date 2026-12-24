import { limitHeadline } from '../lib/mei-limit';
import { formatReais } from '../lib/money';
import type { MeiLimit } from '../lib/session';

/** O quanto do limite do MEI foi usado, em texto e em barra. */
export function LimitBar({ limit, revenue }: { limit: MeiLimit; revenue: string }) {
  const { amount, status, usedPercent, remaining } = limit;
  const exceeded = status === 'EXCEEDED' || status === 'EXCEEDED_TOLERANCE';
  return (
    <div className="flex flex-col gap-3">
      <p className="font-semibold">{limitHeadline(limit)}</p>
      <div aria-hidden="true" className="h-3 overflow-hidden rounded-full bg-primaria-claro">
        <div
          className={`h-full ${exceeded ? 'bg-acao' : 'bg-primaria'}`}
          style={{ width: `${Math.min(Number(usedPercent), 100)}%` }}
        />
      </div>
      <p>
        {formatReais(revenue)} de {formatReais(amount)}.
        {!exceeded && ` Ainda cabem ${formatReais(remaining)}.`}
      </p>
    </div>
  );
}
