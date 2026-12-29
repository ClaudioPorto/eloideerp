import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { type CompanyTarget, RecurringTitlesService } from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import type { Scope } from '../vehicles/vehicles.service.ts';
import { dailyGoals } from './shift-result.ts';

export interface GoalData {
  /** Quanto a pessoa quer para ela, além das contas do mês. */
  monthlyIncome: Prisma.Decimal;
  daysPerMonth: number;
}

/** Quanto precisa sobrar em cada dia de trabalho. As contas do mês vêm das contas fixas. */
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
    const goal = await tx.driverGoal.findUnique({
      where: { tenantId_companyId: { tenantId, companyId } },
    });
    const monthlyBills = await this.recurring.monthlyExpenses(tx, tenantId, companyId);
    const daily = goal && dailyGoals({ ...goal, monthlyBills });
    return {
      monthlyIncome: goal && moneyToJson(goal.monthlyIncome),
      daysPerMonth: goal && goal.daysPerMonth,
      monthlyBills: moneyToJson(monthlyBills),
      dailyMinimum: daily && moneyToJson(daily.minimum),
      dailyTarget: daily && moneyToJson(daily.target),
    };
  }
}
