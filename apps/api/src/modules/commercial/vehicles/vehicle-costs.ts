import { Prisma } from '../../../generated/prisma/client.ts';
import { daysBetween } from '../../../shared/time/civil-date.ts';

type Decimal = Prisma.Decimal;

/** Com dois tanques já dá para saber o consumo: o primeiro abastecimento só marca a partida. */
const LEAST_REFUELS = 3;
/** Os últimos mostram como o veículo está hoje. */
const MOST_REFUELS = 11;
/** Avisa quando falta um décimo da duração, no máximo estes km, ou poucos dias no ritmo atual. */
const NOTICE = { share: 10, mostKm: 1000, days: 15 };
/** Uma viagem longa no primeiro dia não vira a média de todo dia. */
const LEAST_DAYS = 7;

export interface Reading {
  date: string;
  odometer: number;
}

export interface Refuel extends Reading {
  liters: Decimal;
  amount: Decimal;
}

export interface Trip {
  date: string;
  kilometers: Decimal;
  /** Se foi vendida depois da última quilometragem anotada, que ainda não a conta. */
  isAfterReading: boolean;
}

export interface FuelUse {
  /** Km por litro. */
  consumption: Decimal | null;
  /** Reais por litro. */
  price: Decimal | null;
  /** `null` se falta o consumo ou o preço. */
  costPerKm: Decimal | null;
  /** Se veio dos abastecimentos, e não do que a pessoa informou. */
  isMeasured: boolean;
}

/**
 * Consumo de verdade: o que entrou no tanque a cada abastecimento repõe o que se gastou desde o
 * anterior. Pelo total pago, serve também para quem alterna gasolina e etanol. Quem não enche o
 * tanque erra um pouco no começo, e o erro some com mais abastecimentos.
 */
export function fuelUseOf(
  refuels: Refuel[],
  informed: { consumption: Decimal | null; fuelPrice: Decimal | null },
): FuelUse {
  const recent = refuels.toSorted((a, b) => a.odometer - b.odometer).slice(-MOST_REFUELS);
  const last = recent.at(-1);
  const kilometers = last ? last.odometer - recent[0]!.odometer : 0;
  if (recent.length >= LEAST_REFUELS && kilometers > 0) {
    const spent = recent.slice(1);
    const liters = sum(spent.map((refuel) => refuel.liters));
    const amount = sum(spent.map((refuel) => refuel.amount));
    return {
      consumption: new Prisma.Decimal(kilometers).div(liters),
      price: amount.div(liters),
      costPerKm: amount.div(kilometers),
      isMeasured: true,
    };
  }
  const { consumption } = informed;
  const price = last ? last.amount.div(last.liters) : informed.fuelPrice;
  return {
    consumption,
    price,
    costPerKm: consumption && price && price.div(consumption),
    isMeasured: false,
  };
}

/** Quatro pneus de R$ 400,00 que duram 50.000 km custam 4 × 400 ÷ 50.000 = R$ 0,032 por km. */
export const partCostPerKm = (part: {
  quantity: Decimal;
  unitCost: Decimal;
  lifespanKm: number;
}): Decimal => part.unitCost.times(part.quantity).div(part.lifespanKm);

/** Nulo se não se sabe quanto gasta de combustível: sem ele, o custo por km enganaria. */
export const costPerKmOf = (fuel: FuelUse, parts: Decimal[]): Decimal | null =>
  fuel.costPerKm && fuel.costPerKm.plus(sum(parts));

/** Quanto o veículo rodou: o km de hoje é o último anotado mais as viagens vendidas depois dele. */
export function mileageOf(readings: Reading[], trips: Trip[], today: string) {
  const odometers = readings.map(({ odometer }) => odometer);
  const first = readings.reduce((a, b) => (b.date < a.date ? b : a));
  const afterReading = sum(
    trips.filter((trip) => trip.isAfterReading).map((trip) => trip.kilometers),
  );
  const odometer = Math.max(...odometers) + afterReading.round().toNumber();
  const kilometers = odometer - Math.min(...odometers);
  const sold = sum(trips.filter(({ date }) => date >= first.date).map((trip) => trip.kilometers))
    .round()
    .toNumber();
  return {
    odometer,
    since: first.date,
    kilometers,
    soldKilometers: Math.min(sold, kilometers),
    dailyKm: kilometers / Math.max(daysBetween(first.date, today), LEAST_DAYS),
  };
}

export type PartStatus = 'OK' | 'SOON' | 'DUE';

export function wearOf(
  part: { installedAtKm: number; lifespanKm: number },
  { odometer, dailyKm }: { odometer: number; dailyKm: number },
) {
  const remainingKm = part.installedAtKm + part.lifespanKm - odometer;
  const daysLeft = dailyKm > 0 ? Math.max(Math.floor(remainingKm / dailyKm), 0) : null;
  const isSoon =
    remainingKm <= Math.min(part.lifespanKm / NOTICE.share, NOTICE.mostKm) ||
    (daysLeft !== null && daysLeft <= NOTICE.days);
  const status: PartStatus = remainingKm <= 0 ? 'DUE' : isSoon ? 'SOON' : 'OK';
  return { remainingKm, daysLeft, status };
}

const sum = (values: Decimal[]) =>
  values.reduce((total, value) => total.plus(value), new Prisma.Decimal(0));
