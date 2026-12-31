import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { type CompanyTarget, RecurringTitlesService } from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { chargesToView, companyDasOf, ownerPayOf } from '../owner-pay/owner-pay.ts';
import { monthlyVehicleCostsOf, type Scope } from '../vehicles/vehicles.service.ts';
import { dailyGoals } from './shift-result.ts';

export interface GoalData {
  /** Salário do dono: quanto quer para si, além das contas do mês. */
  monthlyIncome: Prisma.Decimal;
  daysPerMonth: number;
}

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
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  get(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      return this.#read(tx, { tenantId, companyId });
    });
  }

  /** Repetir com os mesmos dados não muda nada. */
  set({ tenantId, companyId, userId }: CompanyTarget, data: GoalData) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const where = { tenantId_companyId: { tenantId, companyId } };
      const current = await tx.driverGoal.findUnique({ where });
      const same =
        current?.monthlyIncome.equals(data.monthlyIncome) &&
        current.daysPerMonth === data.daysPerMonth;
      if (!same) {
        await tx.driverGoal.upsert({
          where,
          create: { ...data, tenantId, companyId },
          update: data,
        });
        const action = 'DRIVER_GOAL_CHANGED';
        await this.audit.record(tx, { tenantId, userId, action, subjectId: companyId });
      }
      return this.#read(tx, { tenantId, companyId });
    });
  }

  async #read(tx: TenantTransaction, { tenantId, companyId }: Scope) {
    const scope = { tenantId, companyId };
    const pay = await ownerPayOf(tx, scope);
    const recurring = await this.recurring.monthlyExpenses(tx, tenantId, companyId);
    const { bills, driving } = await monthlyVehicleCostsOf(tx, scope);
    // Quem já cadastrou o DAS como conta fixa não o paga duas vezes.
    const isDasInBills = recurring.some(({ description }) => DAS.test(description));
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
      driving: driving &&
        daily && {
          kilometers: driving.kilometers,
          cost: moneyToJson(driving.cost),
          revenue: moneyToJson(daily.target.plus(driving.cost)),
        },
    };
  }
}

const sum = (values: Prisma.Decimal[]) =>
  values.reduce((total, value) => total.plus(value), new Prisma.Decimal(0));

const DAS = /\bDAS\b/i;
