import type { Vehicle } from '../../../lib/session';
import { formatUnitCost, profitOf } from '../../../lib/vehicles';

/** Quanto custa cada km com o que já foi informado. Não aparece sem o combustível. */
export function CostSoFar({ vehicle }: { vehicle: Vehicle }) {
  const { fuels, variableCostPerKm, fixedCosts, costPerKm } = vehicle;
  const fuel = fuels[0].use.costPerKm;
  if (fuel === null || variableCostPerKm === null || costPerKm === null) return null;
  const lines = [
    { label: 'Combustível', value: fuel },
    ...(vehicle.parts.length > 0
      ? [{ label: 'Pneus, óleo e outras trocas', value: profitOf(variableCostPerKm, fuel) }]
      : []),
    ...(fixedCosts ? [{ label: 'Custos do ano', value: fixedCosts.costPerKm }] : []),
  ];
  return (
    <dl className="flex flex-col gap-1 rounded-xl bg-primaria-claro p-4">
      {lines.map(({ label, value }) => (
        <div key={label} className="flex flex-wrap justify-between gap-x-4">
          <dt>{label}</dt>
          <dd>{formatUnitCost(value)}</dd>
        </div>
      ))}
      <div className="flex flex-wrap justify-between gap-x-4 border-t border-primaria/40 pt-1 text-lg font-semibold">
        <dt>Cada km custa</dt>
        <dd>{formatUnitCost(costPerKm)}</dd>
      </div>
    </dl>
  );
}
