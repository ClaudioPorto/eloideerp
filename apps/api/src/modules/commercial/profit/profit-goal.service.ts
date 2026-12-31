import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson, roundMoney } from '../../../shared/money/money.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { type CompanyTarget, RecurringTitlesService } from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { companyDasOf, hasDasIn, ownerPayOf } from '../owner-pay/owner-pay.ts';
import { costsOf, unitCostToJson } from '../products/costs.ts';
import { kilometerCostsOf, type Scope } from '../vehicles/vehicles.service.ts';
import { kilometerGoals, priceFor } from './profit.ts';

export interface ProfitGoalData {
  /** Em % sobre o custo. */
  profitPercent: Prisma.Decimal;
  /** Sem ele, as horas não mudam. */
  hoursPerDay?: Prisma.Decimal | null | undefined;
}

const ZERO = new Prisma.Decimal(0);

/** O lucro que a empresa quer sobre o custo e o preço a que ele leva. */
@Injectable()
export class ProfitGoalService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(RecurringTitlesService) private readonly recurring: RecurringTitlesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  get(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      return this.#read(tx, { tenantId, companyId });
    });
  }

  /** Repetir com os mesmos dados não muda nada. */
  set({ tenantId, companyId, userId }: CompanyTarget, data: ProfitGoalData) {
    const { profitPercent } = data;
    return retryOnDuplicate('ProfitGoal', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await this.companies.requireCompany(tx, tenantId, companyId);
        const where = { tenantId_companyId: { tenantId, companyId } };
        const current = await tx.profitGoal.findUnique({ where });
        const hoursPerDay =
          data.hoursPerDay === undefined ? (current?.hoursPerDay ?? null) : data.hoursPerDay;
        const isSame =
          current?.profitPercent.equals(profitPercent) &&
          String(current.hoursPerDay) === String(hoursPerDay);
        if (!isSame) {
          const change = { profitPercent, hoursPerDay };
          await tx.profitGoal.upsert({
            where,
            create: { ...change, tenantId, companyId },
            update: change,
          });
          const action = 'PROFIT_GOAL_CHANGED';
          await this.audit.record(tx, { tenantId, userId, action, subjectId: companyId });
        }
        return this.#read(tx, { tenantId, companyId });
      }),
    );
  }

  async #read(tx: TenantTransaction, { tenantId, companyId }: Scope) {
    const scope = { tenantId, companyId };
    const goal = await tx.profitGoal.findUnique({ where: { tenantId_companyId: scope } });
    const percent = goal?.profitPercent ?? null;
    const hoursPerDay = goal?.hoursPerDay ?? null;
    const costs = await kilometerCostsOf(tx, scope);
    const isSalaryInVehicle = costs.some(({ hasSalary }) => hasSalary);
    const { daysPerMonth, ...company } = await this.#companyCosts(tx, scope, {
      isSalaryInVehicle,
      vehicleIds: costs.map(({ id }) => id),
    });
    const monthlyCosts = company.bills.plus(company.salary ?? 0).plus(company.charges);
    const vehicles = kilometerGoals(costs, { monthlyCosts, percent, daysPerMonth, hoursPerDay });
    const main = vehicles.find(({ isMain }) => isMain);
    return {
      profitPercent: percent?.toFixed() ?? null,
      hoursPerDay: hoursPerDay?.toFixed() ?? null,
      daysPerMonth,
      isSalaryInVehicle,
      companyCosts: {
        bills: moneyToJson(company.bills),
        salary: company.salary && moneyToJson(company.salary),
        charges: moneyToJson(company.charges),
        total: moneyToJson(monthlyCosts),
      },
      vehicles: vehicles.map(({ id, name, isMain, kilometersPerDay, ...goal }) => ({
        ...{ id, name, isMain },
        vehicleCostPerKm: unitCostToJson(goal.vehicleCostPerKm),
        companyCostPerKm: unitCostToJson(goal.companyCostPerKm),
        costPerKm: unitCostToJson(goal.costPerKm),
        billsPerKm: unitCostToJson(goal.billsPerKm),
        profitPerKm: unitCostToJson(goal.profitPerKm),
        pricePerKm: unitCostToJson(goal.pricePerKm),
        kilometersPerDay: kilometersPerDay && kilometersPerDay.toDecimalPlaces(1).toNumber(),
        costPerDay: optionalMoney(goal.costPerDay),
        perDay: optionalMoney(goal.perDay),
        perHour: optionalMoney(goal.perHour),
        perMinute: optionalMoney(goal.perMinute),
      })),
      products: await productGoals(tx, scope, percent, main),
    };
  }

  /**
   * O que a empresa paga por mês e que não está no custo dos veículos. Com o salário em um deles, os
   * encargos também estão lá, e só ficam as contas fixas, sem repetir o DAS. A conta fixa de um
   * veículo ativo, como o financiamento, já está no custo dele.
   */
  async #companyCosts(
    tx: TenantTransaction,
    scope: Scope,
    { isSalaryInVehicle, vehicleIds }: { isSalaryInVehicle: boolean; vehicleIds: string[] },
  ) {
    const { tenantId, companyId } = scope;
    const pay = await ownerPayOf(tx, scope);
    const recurring = (await this.recurring.monthlyExpenses(tx, tenantId, companyId)).filter(
      ({ vehicleId }) => !vehicleId || !vehicleIds.includes(vehicleId),
    );
    const daysPerMonth = pay?.daysPerMonth ?? null;
    if (isSalaryInVehicle && pay) {
      const others = recurring.filter((bill) => !hasDasIn([bill]));
      return { bills: sum(others), salary: null, charges: ZERO, daysPerMonth };
    }
    const das = pay ? pay.charges.das : await companyDasOf(tx, scope);
    const dasToAdd = (!hasDasIn(recurring) && das) || ZERO;
    const reserves = pay ? pay.charges.thirteenth.plus(pay.charges.vacation) : ZERO;
    return {
      bills: sum(recurring),
      salary: isSalaryInVehicle ? null : (pay?.salary ?? null),
      charges: reserves.plus(dasToAdd),
      daysPerMonth,
    };
  }
}

/** O preço de cada item vendido. A viagem usa o custo de tudo por km, do veículo principal. */
async function productGoals(
  tx: TenantTransaction,
  { tenantId, companyId }: Scope,
  companyPercent: Prisma.Decimal | null,
  main: { costPerKm: Prisma.Decimal | null } | undefined,
) {
  const products = await tx.product.findMany({
    where: { tenantId, companyId, archivedAt: null, forSale: true },
    select: { id: true, unit: true, profitPercent: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  const costs = await costsOf(tx, tenantId, companyId);
  return products.flatMap(({ id, unit, profitPercent }) => {
    const percent = profitPercent ?? companyPercent;
    if (!percent) return [];
    const isFromVehicle = unit === 'KILOMETER' && main !== undefined;
    const cost = isFromVehicle ? main.costPerKm : costs.get(id)!.unit;
    return [
      {
        productId: id,
        profitPercent: percent.toFixed(),
        isOwn: profitPercent !== null,
        cost: unitCostToJson(cost),
        isFromVehicle,
        price: optionalMoney(cost && priceFor(cost, percent)),
      },
    ];
  });
}

const sum = (bills: { amount: Prisma.Decimal }[]) =>
  bills.reduce((total, { amount }) => total.plus(amount), ZERO);

const optionalMoney = (value: Prisma.Decimal | null | undefined) =>
  value ? moneyToJson(roundMoney(value)) : null;
