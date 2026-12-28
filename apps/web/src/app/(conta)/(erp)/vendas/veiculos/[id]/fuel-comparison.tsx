import { Chip } from '../../../../../../components/icon-tile';
import { cardClass, cardTitleClass } from '../../../../../../components/ui';
import { formatReais } from '../../../../../../lib/money';
import { formatQuantity } from '../../../../../../lib/quote';
import type { Vehicle, VehicleFuel } from '../../../../../../lib/session';
import { formatUnitCost, FUELS, savingText } from '../../../../../../lib/vehicles';

/** Quanto custa rodar com cada combustível e quanto se economiza com o mais barato. */
export function FuelComparison({ vehicle: { fuels } }: { vehicle: Vehicle }) {
  if (fuels.length < 2) return null;
  const [main] = fuels;
  const most = Math.max(...fuels.map(({ use }) => Number(use.costPerKm)));
  const cheapest = fuels.find(({ isCheapest }) => isCheapest);
  return (
    <section
      aria-labelledby="comparacao"
      className={`${cardClass} flex min-w-0 flex-col gap-3 lg:col-span-2`}
    >
      <h2 id="comparacao" className={cardTitleClass}>
        Qual combustível compensa
      </h2>
      {cheapest && (
        <p className="rounded-xl bg-sucesso-claro px-4 py-3">
          <strong>{FUELS[cheapest.fuel].name}</strong> é o mais barato por km hoje.
          {Number(cheapest.yearlySaving) > 0 &&
            ` Em um ano, economiza cerca de ${formatReais(cheapest.yearlySaving!)}.`}
        </p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {fuels.map((item) => (
          <li
            key={item.fuel}
            className="flex min-w-0 flex-col gap-2 rounded-xl border border-areia p-4 wrap-anywhere"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">{FUELS[item.fuel].name}</h3>
              {item.isCheapest && <Chip tone="success">Mais barato</Chip>}
              {item === main && !item.isCheapest && <Chip tone="neutral">Mais usado</Chip>}
            </div>
            <Cost item={item} most={most} />
            {item !== main && item.savingPerKm && (
              <p className="text-sm font-medium">{savingText(item.savingPerKm, main.fuel)}.</p>
            )}
          </li>
        ))}
      </ul>
      <p className="text-sm">
        Só o combustível entra nesta comparação. O óleo, os pneus e os custos do ano são os mesmos
        com qualquer um.
      </p>
    </section>
  );
}

function Cost({ item: { fuel, use }, most }: { item: VehicleFuel; most: number }) {
  const { consumption, price, costPerKm } = use;
  if (costPerKm === null) {
    return (
      <p>
        {consumption === null ? `Falta quantos km faz por ${FUELS[fuel].one}` : 'Falta o preço'}.
        Edite o veículo ou registre os abastecimentos.
      </p>
    );
  }
  return (
    <>
      <p className="text-2xl font-bold">
        {formatUnitCost(costPerKm)} <span className="text-base font-normal">por km</span>
      </p>
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-primaria-claro">
        <div
          className="h-full rounded-full bg-primaria"
          style={{ width: `${(Number(costPerKm) / most) * 100}%` }}
        />
      </div>
      <p className="text-sm">
        {formatQuantity(consumption!)} km/{FUELS[fuel].label}, a {formatUnitCost(price!)} o{' '}
        {FUELS[fuel].one}. {fuelSource(use)}
      </p>
    </>
  );
}

/** De onde vieram os números. */
export function fuelSource({ isMeasured, priceSource }: VehicleFuel['use']): string {
  const consumption = isMeasured
    ? 'Consumo medido nos abastecimentos'
    : 'Consumo que você informou';
  const price = {
    PRODUCT: ' e preço do cadastro',
    REFUEL: ' e último preço pago',
    INFORMED: isMeasured ? ' e preço que você informou' : ', como o preço',
  };
  return `${consumption}${priceSource ? price[priceSource] : ''}.`;
}
