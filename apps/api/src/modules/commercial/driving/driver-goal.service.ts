import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { type CompanyTarget, RecurringTitlesService } from '../../financial/index.ts';
import { type SalaryData, OwnerPayService } from '../owner-pay/owner-pay.service.ts';
import { chargesToView, companyDasOf, hasDasIn, ownerPayOf } from '../owner-pay/owner-pay.ts';
import { monthlyVehicleCostsOf, type Scope } from '../vehicles/vehicles.service.ts';
import { dailyGoals } from './shift-result.ts';

/**
 * Quanto precisa sobrar em cada dia de trabalho para pagar tudo: as contas fixas, um doze avos do que
 * cada veículo custa por ano, o salário do dono e os encargos dele.
 */
@Injectable()
export class DriverGoalService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(RecurringTitlesService) private readonly recurring: RecurringTitlesService,
    @Inject(OwnerPayService) private readonly ownerPay: OwnerPayService,
  ) {}

  get(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      return this.#read(tx, { tenantId, companyId });
    });
  }

  /** Repetir com os mesmos dados não muda nada. */
  set(target: CompanyTarget, data: SalaryData) {
    const { tenantId, companyId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      await this.ownerPay.changeSalary(tx, target, data);
      return this.#read(tx, { tenantId, companyId });
    });
  }

  async #read(tx: TenantTransaction, { tenantId, companyId }: Scope) {
    const scope = { tenantId, companyId };
    const pay = await ownerPayOf(tx, scope);
    const recurring = await this.recurring.monthlyExpenses(tx, tenantId, companyId);
    const { bills, driving } = await monthlyVehicleCostsOf(tx, scope);
    // Quem já cadastrou o DAS como conta fixa não o paga duas vezes.
    const isDasInBills = hasDasIn(recurring);
    const charges = pay?.charges;
    const chargesToAdd = isDasInBills ? charges?.total.minus(charges.das ?? 0) : charges?.total;
    const recurringBills = sum(recurring.map(({ amount }) => amount));
    const vehicleBills = sum(bills.map(({ amount }) => amount));
    const monthlyBills = recurringBills.plus(vehicleBills).plus(chargesToAdd ?? 0);
    const das = pay ? pay.charges.das : await companyDasOf(tx, scope);
    const fixedBills = recurringBills.plus(vehicleBills).plus((!isDasInBills && das) || 0);
    const daily =
      pay &&
      dailyGoals({ monthlyIncome: pay.salary, daysPerMonth: pay.daysPerMonth, monthlyBills });
    return {
      monthlyIncome: pay && moneyToJson(pay.salary),
      daysPerMonth: pay && pay.daysPerMonth,
      monthlyBills: moneyToJson(monthlyBills),
      dailyMinimum: daily && moneyToJson(daily.minimum),
      dailyTarget: daily && moneyToJson(daily.target),
      // O que não muda com o salário: o app soma o 13º e as férias quando a meta muda sem internet.
      fixedBills: moneyToJson(fixedBills),
      recurringBills: moneyToJson(recurringBills),
      vehicleBills: bills.map(({ amount, ...bill }) => ({ ...bill, amount: moneyToJson(amount) })),
      charges: charges ? { ...chargesToView(charges), isDasInBills } : null,
      // Vai também sem a meta: o app soma os dois quando ela é definida sem internet.
      driving: driving && {
        kilometers: driving.kilometers,
        cost: moneyToJson(driving.cost),
        revenue: moneyToJson(driving.cost.plus(daily?.target ?? 0)),
      },
    };
  }
}

const sum = (values: Prisma.Decimal[]) =>
  values.reduce((total, value) => total.plus(value), new Prisma.Decimal(0));
