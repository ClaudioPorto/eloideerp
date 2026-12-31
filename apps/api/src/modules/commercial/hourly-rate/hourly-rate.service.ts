import { Inject, Injectable } from '@nestjs/common';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { todayInBrazil } from '../../../shared/time/civil-date.ts';
import { CompaniesService, ProfilesService } from '../../enterprise/index.ts';
import { type CompanyTarget, ContactsService, type RatePlanData } from '../../financial/index.ts';
import { hourlyRate, monthlyDas, WORKED_MONTHS } from './hourly-rate.ts';
import { rulesOf } from './rules.ts';

type Reader = Omit<CompanyTarget, 'userId'>;

/** Quanto um terceiro precisa cobrar por hora para ganhar o que deseja. É uma estimativa. */
@Injectable()
export class HourlyRateService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(ProfilesService) private readonly profiles: ProfilesService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
  ) {}

  get(target: Reader, collaboratorId: string) {
    return this.database.withTenant(target.tenantId, async (tx) => {
      await this.companies.requireCompany(tx, target.tenantId, target.companyId);
      return this.#view(tx, target, collaboratorId);
    });
  }

  save(target: CompanyTarget, collaboratorId: string, data: RatePlanData) {
    return this.database.withTenant(target.tenantId, async (tx) => {
      await this.companies.requireCompany(tx, target.tenantId, target.companyId);
      await this.contacts.saveRatePlan(tx, target, collaboratorId, data);
      return this.#view(tx, target, collaboratorId);
    });
  }

  async #view(tx: TenantTransaction, { tenantId, companyId }: Reader, collaboratorId: string) {
    const { plan, bond } = await this.contacts.ratePlan(tx, tenantId, companyId, collaboratorId);
    if (!plan) return { plan: null, result: null };
    const profile = await this.profiles.current(tx, tenantId, companyId);
    const { rule, rates, limit } = await rulesOf(tx, todayInBrazil());
    // Quem aluga o espaço recebe dos próprios clientes, e o MEI que contrata não desconta INSS
    // (Lei 10.666/2003, art. 4º, § 3º): nos dois casos a pessoa paga sozinha.
    const withheld = bond === 'COMMISSION' && profile?.framework !== 'MEI';
    const contributionPercent = withheld ? rule.withheldPercent : rule.ownPercent;
    const isMei = plan.workAs === 'MEI';
    const result = hourlyRate(
      plan,
      isMei ? { workAs: 'MEI' } : { workAs: 'INDIVIDUAL', contributionPercent, withheld },
      rates,
    );
    return {
      plan: {
        workAs: plan.workAs,
        desiredPay: moneyToJson(plan.desiredPay),
        workExpenses: moneyToJson(plan.workExpenses),
        daysPerMonth: plan.daysPerMonth,
        hoursPerDay: plan.hoursPerDay.toFixed(),
      },
      result: {
        vacation: moneyToJson(result.vacation),
        thirteenth: moneyToJson(result.thirteenth),
        das: moneyToJson(result.das),
        socialSecurity: moneyToJson(result.socialSecurity),
        incomeTax: moneyToJson(result.incomeTax),
        total: moneyToJson(result.total),
        hours: result.hours.toFixed(),
        daily: moneyToJson(result.daily),
        hourly: moneyToJson(result.hourly),
        payPerHour: moneyToJson(result.payPerHour),
        contributionPercent: contributionPercent.toFixed(),
        withheld,
        meiDas: moneyToJson(monthlyDas(rates)),
        meiAnnualLimit: moneyToJson(limit),
        isAboveMeiLimit: result.total.times(WORKED_MONTHS).gt(limit),
        tablesYear: rule.tablesYear,
        sources: isMei
          ? [{ name: rule.dasBasis, url: rule.dasSourceUrl }]
          : [
              { name: rule.contributionBasis, url: rule.contributionSourceUrl },
              { name: rule.incomeTaxBasis, url: rule.incomeTaxSourceUrl },
            ],
      },
    };
  }
}
