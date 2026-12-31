import { formatReais } from '../lib/money';
import { chargeLines } from '../lib/salary';
import type { SalaryCharges } from '../lib/session';

/** Os encargos do salário do dono, um por linha. */
export const ChargeList = ({ charges, salary }: { charges: SalaryCharges; salary?: string }) => (
  <dl className="flex flex-col gap-1 rounded-xl bg-primaria-claro p-4">
    {[...(salary ? [['Salário', salary] as const] : []), ...chargeLines(charges)].map(
      ([label, amount]) => (
        <div key={label} className="flex flex-wrap justify-between gap-x-4">
          <dt>{label}</dt>
          <dd className="font-medium">{formatReais(amount)}</dd>
        </div>
      ),
    )}
  </dl>
);
