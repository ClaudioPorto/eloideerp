import { Prisma } from '../../../generated/prisma/client.ts';

type Decimal = Prisma.Decimal;

const MONTHS = 12;
const MINUTES = 60;

/**
 * O lucro desejado é uma parte do custo, e não do preço: com 30%, o que custa R$ 1,00 é vendido por
 * R$ 1,30. É uma conta intermediária, sem arredondar (ADR-0006).
 */
export const priceFor = (cost: Decimal, percent: Decimal): Decimal =>
  cost.plus(cost.times(percent).div(100));

export interface KilometerVehicle {
  id: string;
  name: string;
  isMain: boolean;
  /** Combustível, desgaste e custos do ano. Nulo se falta o combustível. */
  costPerKm: Decimal | null;
  /** Perda de valor que está em `costPerKm`: é custo, mas não é um pagamento. */
  depreciationPerKm: Decimal | null;
  /** Em um ano. Nulo se a pessoa não informou e ainda não dá para medir. */
  yearlyKm: Decimal | null;
}

export interface CompanyPace {
  /** Contas, salário e encargos que não estão no custo de nenhum veículo. */
  monthlyCosts: Decimal;
  percent: Decimal | null;
  daysPerMonth: number | null;
  hoursPerDay: Decimal | null;
}

/**
 * Quanto cobrar por km para pagar tudo e ainda ter o lucro desejado, e quanto isso dá por dia, por
 * hora e por minuto.
 *
 * O que a empresa paga além dos veículos é dividido por todos os km que eles rodam no ano, para cada
 * km levar a sua parte, seja de qual veículo for.
 */
export function kilometerGoals(
  vehicles: KilometerVehicle[],
  { monthlyCosts, percent, daysPerMonth, hoursPerDay }: CompanyPace,
) {
  const yearlyKm = vehicles.reduce(
    (total, vehicle) => total.plus(vehicle.yearlyKm ?? 0),
    new Prisma.Decimal(0),
  );
  const companyCostPerKm = yearlyKm.gt(0) ? monthlyCosts.times(MONTHS).div(yearlyKm) : null;
  return vehicles.map((vehicle) => {
    const { id, name, isMain, costPerKm: vehicleCostPerKm, depreciationPerKm } = vehicle;
    const share = vehicle.yearlyKm && companyCostPerKm;
    const costPerKm = vehicleCostPerKm && share && vehicleCostPerKm.plus(share);
    const billsPerKm = costPerKm && costPerKm.minus(depreciationPerKm ?? 0);
    const pricePerKm = costPerKm && percent && priceFor(costPerKm, percent);
    const kilometersPerDay =
      vehicle.yearlyKm && daysPerMonth ? vehicle.yearlyKm.div(MONTHS).div(daysPerMonth) : null;
    const perDay = pricePerKm && kilometersPerDay && pricePerKm.times(kilometersPerDay);
    const perHour = perDay && hoursPerDay && perDay.div(hoursPerDay);
    return {
      ...{ id, name, isMain, vehicleCostPerKm, companyCostPerKm: share, costPerKm },
      ...{ profitPerKm: pricePerKm && costPerKm && pricePerKm.minus(costPerKm), pricePerKm },
      /** Quanto faturar para pagar tudo, sem lucro nem perda de valor. */
      billsPerKm,
      ...{ kilometersPerDay, costPerDay: costPerKm && kilometersPerDay?.times(costPerKm) },
      ...{ perDay, perHour, perMinute: perHour && perHour.div(MINUTES) },
    };
  });
}
