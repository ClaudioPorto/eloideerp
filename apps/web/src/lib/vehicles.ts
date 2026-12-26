import type { Fuel, Product, Vehicle, VehiclePart } from './session';
import { fromParts, type Need, toParts } from './stock';

interface FuelInfo {
  name: string;
  /** Como se compra: "Quantos litros?", "Preço do litro". */
  one: string;
  many: string;
  label: string;
}

const LITER = { one: 'litro', many: 'litros', label: 'L' };

export const FUELS: Record<Fuel, FuelInfo> = {
  FLEX: { name: 'Flex (gasolina e etanol)', ...LITER },
  GASOLINE: { name: 'Gasolina', ...LITER },
  ETHANOL: { name: 'Etanol', ...LITER },
  DIESEL: { name: 'Diesel', ...LITER },
  GAS: { name: 'Gás (GNV)', one: 'metro cúbico', many: 'metros cúbicos', label: 'm³' },
  ELECTRIC: { name: 'Elétrico', one: 'kWh', many: 'kWh', label: 'kWh' },
};

const KM = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });

/** 52300 vira "52.300 km". */
export const formatKm = (kilometers: number | string): string =>
  `${KM.format(kilometers as number)} km`;

// O centavo não mostra quanto um pneu custa em cada km.
const SMALL_REAIS = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

/** Custo de cada km ou unidade: "0.008" vira "R$ 0,008". */
export const formatUnitCost = (cost: string): string => SMALL_REAIS.format(cost as `${number}`);

/** Lê um km digitado, como "52.300" ou "52300". `null` quando não entende. */
export function parseKm(typed: string): number | null {
  const text = typed.trim();
  return /^(\d{1,7}|\d{1,3}(\.\d{3})+)$/.test(text) ? Number(text.replaceAll('.', '')) : null;
}

/** "ABC1234" vira "ABC-1234". A placa nova, com letra no meio, não tem traço. */
export const formatPlate = (plate: string): string =>
  /^[A-Z]{3}\d{4}$/.test(plate) ? `${plate.slice(0, 3)}-${plate.slice(3)}` : plate;

/** Preço menos custo, exato. É só para mostrar: nada é gravado com ele. */
export const profitOf = (price: string, cost: string): string =>
  fromParts(toParts(price) - toParts(cost));

/** Quanto falta para a troca, ou quanto já passou. */
export function wearText({ remainingKm, daysLeft }: VehiclePart): string {
  if (remainingKm <= 0) {
    return remainingKm === 0
      ? 'Chegou a hora de trocar'
      : `Passou ${formatKm(-remainingKm)} da hora de trocar`;
  }
  const days =
    daysLeft !== null && daysLeft <= 90
      ? `, cerca de ${daysLeft} ${daysLeft === 1 ? 'dia' : 'dias'}`
      : '';
  return `Faltam ${formatKm(remainingKm)}${days}`;
}

/** Trocas que estão perto ou atrasadas, com o veículo de cada uma. */
export const dueParts = (vehicles: Vehicle[]): { vehicle: Vehicle; part: VehiclePart }[] =>
  vehicles
    .filter(({ archived }) => !archived)
    .flatMap((vehicle) =>
      vehicle.parts.filter(({ status }) => status !== 'OK').map((part) => ({ vehicle, part })),
    )
    .sort((a, b) => a.part.remainingKm - b.part.remainingKm);

/** O que essas trocas vão tirar do estoque, para entrar nas compras sugeridas. */
export const partNeeds = (vehicles: Vehicle[]): Need[] =>
  dueParts(vehicles).flatMap(({ part: { product, quantity } }) =>
    product ? [{ productId: product.id, quantity }] : [],
  );

/** Os itens vendidos por km. */
export const isTrip = (product: Pick<Product, 'unit'> | undefined): boolean =>
  product?.unit === 'KILOMETER';
