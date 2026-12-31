import { Prisma } from '../../../generated/prisma/client.ts';
import type { VehicleCostPeriod, VehicleFuel } from '../../../generated/prisma/enums.ts';
import { addDays, daysBetween } from '../../../shared/time/civil-date.ts';

type Decimal = Prisma.Decimal;

/** Com dois tanques já dá para saber o consumo: o primeiro abastecimento só marca a partida. */
const LEAST_TANKS = 2;
/** Os últimos mostram como o veículo está hoje. */
const MOST_TANKS = 10;
/** Avisa quando falta um décimo da duração, no máximo estes km, ou poucos dias no ritmo atual. */
const NOTICE = { share: 10, mostKm: 1000, days: 15 };
/** Uma viagem longa no primeiro dia não vira a média de todo dia. */
const LEAST_DAYS = 7;
const YEAR = 365;
const MONTHS = 12;
/** Com menos de três meses anotados, umas férias mudariam demais os km do ano. */
const LEAST_MEASURED_DAYS = 90;

export interface Reading {
  date: string;
  odometer: number;
}

export interface Refuel extends Reading {
  fuel: VehicleFuel;
  liters: Decimal;
  amount: Decimal;
}

export interface Trip {
  date: string;
  kilometers: Decimal;
  /** Se foi vendida depois da última quilometragem anotada, que ainda não a conta. */
  isAfterReading: boolean;
}

/** De onde veio o preço: do cadastro de produtos, do último abastecimento ou da pessoa. */
export type PriceSource = 'PRODUCT' | 'REFUEL' | 'INFORMED';

export interface FuelUse {
  /** Km por litro. */
  consumption: Decimal | null;
  /** Reais por litro. */
  price: Decimal | null;
  priceSource: PriceSource | null;
  /** `null` se falta o consumo ou o preço. */
  costPerKm: Decimal | null;
  /** Se o consumo veio dos abastecimentos, e não do que a pessoa informou. */
  isMeasured: boolean;
}

/**
 * Consumo de verdade: o que entrou no tanque a cada abastecimento repõe o que se gastou desde o
 * anterior. Quem não enche o tanque erra um pouco no começo, e o erro some com mais abastecimentos.
 * Com mais de um combustível, só contam os km entre dois abastecimentos seguidos do mesmo: nos
 * outros, não dá para saber quanto se rodou com cada um.
 *
 * O preço é o do produto escolhido no cadastro. Sem ele, é o último pago, para o custo ser o de hoje.
 */
export function fuelUseOf(
  refuels: Refuel[],
  informed: {
    fuel: VehicleFuel;
    consumption: Decimal | null;
    fuelPrice: Decimal | null;
    /** Custo do produto escolhido no cadastro. */
    productCost: Decimal | null;
  },
): FuelUse {
  const ordered = refuels.toSorted((a, b) => a.odometer - b.odometer);
  const tanks = ordered
    .slice(1)
    .map((refuel, index) => ({ refuel, previous: ordered[index]! }))
    .filter(({ refuel, previous }) =>
      [refuel, previous].every(({ fuel }) => fuel === informed.fuel),
    )
    .slice(-MOST_TANKS);
  const kilometers = tanks.reduce(
    (total, { refuel, previous }) => total + refuel.odometer - previous.odometer,
    0,
  );
  const isMeasured = tanks.length >= LEAST_TANKS && kilometers > 0;
  const consumption = isMeasured
    ? new Prisma.Decimal(kilometers).div(sum(tanks.map(({ refuel }) => refuel.liters)))
    : informed.consumption;
  const last = ordered.findLast(({ fuel }) => fuel === informed.fuel);
  const paid = last ? last.amount.div(last.liters) : null;
  const price = informed.productCost ?? paid ?? informed.fuelPrice;
  return {
    consumption,
    price,
    priceSource: informed.productCost ? 'PRODUCT' : paid ? 'REFUEL' : price && 'INFORMED',
    costPerKm: consumption && price && price.div(consumption),
    isMeasured,
  };
}

/**
 * Quanto se economiza com cada combustível no lugar do mais usado, que é o primeiro. Negativo se
 * sai mais caro. `null` se falta algum custo.
 */
export function savingsOf(uses: FuelUse[], yearlyKm: number | null) {
  const costs = uses.map(({ costPerKm }) => costPerKm);
  const known = costs.filter((cost) => cost !== null);
  const least = known.length > 1 ? Prisma.Decimal.min(...known) : null;
  return costs.map((cost) => {
    const perKm = costs[0] && cost && costs[0].minus(cost);
    return {
      perKm: perKm ?? null,
      perYear: perKm && yearlyKm ? perKm.times(yearlyKm) : null,
      isCheapest: least !== null && cost !== null && cost.equals(least),
    };
  });
}

/** Quatro pneus de R$ 400,00 que duram 50.000 km custam 4 × 400 ÷ 50.000 = R$ 0,032 por km. */
export const partCostPerKm = (part: {
  quantity: Decimal;
  unitCost: Decimal;
  lifespanKm: number;
}): Decimal => part.unitCost.times(part.quantity).div(part.lifespanKm);

/** O que só se gasta rodando. Nulo se falta o combustível: sem ele, o custo por km enganaria. */
export const variableCostOf = (fuel: FuelUse, parts: Decimal[]): Decimal | null =>
  fuel.costPerKm && fuel.costPerKm.plus(sum(parts));

/** Conta sem campo próprio: financiamento, salário e encargos, garagem. */
export interface ExtraCost {
  name: string;
  amount: Decimal;
  /** De quanto em quanto tempo se paga o valor. */
  period: VehicleCostPeriod;
  /** Só no financiamento em que a pessoa disse quanto pegou emprestado. */
  financed?: { amount: Decimal; installments: number } | null;
}

export const yearlyAmountOf = ({ amount, period }: ExtraCost): Decimal =>
  period === 'MONTH' ? amount.times(MONTHS) : amount;

/**
 * O que a conta pesa no custo do ano. A parcela paga o veículo e os juros. Se a desvalorização já
 * conta o preço dele, só os juros entram: 48 × R$ 900,00 para financiar R$ 30.000,00 são R$ 275,00
 * de juros por mês.
 */
export function yearlyCostOf(extra: ExtraCost, hasDepreciation: boolean): Decimal {
  const { amount, financed } = extra;
  if (!financed || !hasDepreciation) return yearlyAmountOf(extra);
  const interest = amount.minus(financed.amount.div(financed.installments));
  return Prisma.Decimal.max(interest, 0).times(MONTHS);
}

/** O que o veículo custa por ano, rodando ou não. Nulo é o que a pessoa não informou. */
export interface FixedCosts {
  insurance: Decimal | null;
  /** IPVA. */
  vehicleTax: Decimal | null;
  licensing: Decimal | null;
  otherYearly: Decimal | null;
  /** Os três da desvalorização vêm juntos. */
  purchasePrice: Decimal | null;
  resalePrice: Decimal | null;
  yearsOfUse: number | null;
  /** Quanto a pessoa acha que roda por ano. */
  yearlyKm: number;
  extras: ExtraCost[];
}

/**
 * Quantos km por ano, pelo que se anotou no último ano. `null` se o histórico é curto. Conta só até
 * a última anotação: o tempo sem anotar não quer dizer que o veículo ficou parado.
 */
export function measuredYearlyKm(readings: Reading[]): number | null {
  const ordered = readings.toSorted((a, b) =>
    a.date === b.date ? a.odometer - b.odometer : a.date < b.date ? -1 : 1,
  );
  const last = ordered.at(-1);
  if (!last) return null;
  const yearAgo = addDays(last.date, -YEAR);
  const first = ordered.findLast(({ date }) => date <= yearAgo) ?? ordered[0]!;
  const days = daysBetween(first.date, last.date);
  const kilometers = last.odometer - first.odometer;
  if (days < LEAST_MEASURED_DAYS || kilometers <= 0) return null;
  return Math.max(Math.round((kilometers * YEAR) / days), 1);
}

/**
 * Seguro de R$ 2.400,00 em quem roda 20.000 km por ano custa R$ 0,12 por km. A desvalorização por
 * ano é a compra menos a venda esperada, dividida pelos anos de uso.
 */
export function fixedCostOf(costs: FixedCosts, readings: Reading[]) {
  const { purchasePrice, resalePrice, yearsOfUse } = costs;
  const depreciation =
    purchasePrice && resalePrice && yearsOfUse
      ? purchasePrice.minus(resalePrice).div(yearsOfUse)
      : null;
  const { insurance, vehicleTax, licensing, otherYearly } = costs;
  const perYear = sum([
    ...[insurance, vehicleTax, licensing, otherYearly, depreciation].filter(
      (cost) => cost !== null,
    ),
    ...costs.extras.map((extra) => yearlyCostOf(extra, depreciation !== null)),
  ]);
  const measured = measuredYearlyKm(readings);
  const kilometers = measured ?? costs.yearlyKm;
  return {
    depreciation,
    perYear,
    kilometers,
    isMeasured: measured !== null,
    costPerKm: perYear.div(kilometers),
  };
}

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
