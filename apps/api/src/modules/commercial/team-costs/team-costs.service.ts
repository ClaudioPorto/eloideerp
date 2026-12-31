import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import type { CollaboratorBond } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { addDays, fromDbDate, toDbDate, todayInBrazil } from '../../../shared/time/civil-date.ts';
import { CompaniesService, ProfilesService } from '../../enterprise/index.ts';
import { RecurringTitlesService } from '../../financial/index.ts';
import { commissionOf } from '../commissions/commission.ts';
import { employeeCost } from './employee-cost.ts';

/**
 * - `MEI`: INSS da empresa de 3% (LC 123/2006, art. 18-C);
 * - `SIMPLES`: já incluído no DAS, menos no Anexo IV (LC 123/2006, art. 13, VI);
 * - `UNSUPPORTED`: outro regime, em que a conta depende do risco da atividade e de terceiros.
 */
export const PAYROLL_REGIMES = ['MEI', 'SIMPLES', 'UNSUPPORTED'] as const;
export type PayrollRegime = (typeof PAYROLL_REGIMES)[number];

/** A comissão varia: vale a dos serviços concluídos neste período. */
const COMMISSION_DAYS = 30;
/** Com quantos dias de antecedência a próxima regra aparece. */
const NOTICE_DAYS = 60;

const ZERO = new Prisma.Decimal(0);

/** Quanto cada colaborador custa por mês. É uma estimativa, e não a folha de pagamento. */
@Injectable()
export class TeamCostsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(ProfilesService) private readonly profiles: ProfilesService,
    @Inject(RecurringTitlesService) private readonly recurring: RecurringTitlesService,
  ) {}

  /** Os ativos que são CLT ou recebem comissão. Quem aluga um espaço é receita, e não custo. */
  get(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const today = todayInBrazil();
      const regime = await this.#regime(tx, tenantId, companyId);
      const { rule, next } = await this.#rules(tx, today);
      const employerPercent = regime === 'MEI' ? rule.meiEmployerPercent : ZERO;
      const people = await tx.person.findMany({
        where: {
          ...{ tenantId, companyId, archivedAt: null },
          collaborator: { bond: { in: ['EMPLOYEE', 'COMMISSION'] } },
        },
        select: { id: true, collaborator: { select: { bond: true } } },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      const salaries = await this.recurring.monthlyExpensesByContact(tx, tenantId, companyId);
      const commissions = await this.#commissions(tx, tenantId, companyId, today);
      const items = people.map(({ id, collaborator }) =>
        toItem(id, collaborator!.bond!, {
          salary: salaries.get(id) ?? ZERO,
          commission: commissions.get(id) ?? ZERO,
          rates: { fgtsPercent: rule.fgtsPercent, employerPercent },
        }),
      );
      return {
        regime,
        employees: people.filter(({ collaborator }) => collaborator!.bond === 'EMPLOYEE').length,
        maxEmployees: regime === 'MEI' ? rule.meiMaxEmployees : null,
        rule: {
          minimumWage: moneyToJson(rule.minimumWage),
          fgtsPercent: rule.fgtsPercent.toFixed(),
          employerPercent: employerPercent.toFixed(),
          legalBasis: rule.legalBasis,
          sourceName: rule.sourceName,
          sourceUrl: rule.sourceUrl,
        },
        next: next && {
          from: fromDbDate(next.fromDate),
          minimumWage: moneyToJson(next.minimumWage),
        },
        items: regime === 'UNSUPPORTED' ? [] : items,
      };
    });
  }

  async #regime(
    tx: TenantTransaction,
    tenantId: string,
    companyId: string,
  ): Promise<PayrollRegime> {
    const profile = await this.profiles.current(tx, tenantId, companyId);
    if (profile?.framework === 'MEI') return 'MEI';
    return profile?.taxRegime === 'SIMPLES_NACIONAL' ? 'SIMPLES' : 'UNSUPPORTED';
  }

  /** A regra de hoje e a que começa em breve. */
  async #rules(tx: TenantTransaction, today: string) {
    const rule = await tx.payrollRule.findFirstOrThrow({
      where: { fromDate: { lte: toDbDate(today) } },
      orderBy: { fromDate: 'desc' },
    });
    const next = await tx.payrollRule.findFirst({
      where: { fromDate: { gt: toDbDate(today), lte: toDbDate(addDays(today, NOTICE_DAYS)) } },
      orderBy: { fromDate: 'asc' },
    });
    return { rule, next };
  }

  async #commissions(tx: TenantTransaction, tenantId: string, companyId: string, today: string) {
    const services = await tx.appointment.findMany({
      where: {
        ...{ tenantId, companyId, status: 'DONE', collaboratorId: { not: null } },
        ...{ amount: { not: null }, commissionRate: { not: null } },
        date: { gt: toDbDate(addDays(today, -COMMISSION_DAYS)), lte: toDbDate(today) },
      },
      select: { collaboratorId: true, amount: true, commissionRate: true },
    });
    const totals = new Map<string, Prisma.Decimal>();
    for (const { collaboratorId, amount, commissionRate } of services) {
      const total = totals.get(collaboratorId!) ?? ZERO;
      totals.set(collaboratorId!, total.plus(commissionOf(amount!, commissionRate!)));
    }
    return totals;
  }
}

/** Sobre o terceiro, o MEI e o Simples fora do Anexo IV não pagam INSS além do que já recolhem. */
function toItem(
  collaboratorId: string,
  bond: CollaboratorBond,
  {
    salary,
    commission,
    rates,
  }: {
    salary: Prisma.Decimal;
    commission: Prisma.Decimal;
    rates: Parameters<typeof employeeCost>[1];
  },
) {
  const isEmployee = bond === 'EMPLOYEE';
  const fixed = isEmployee ? salary : ZERO;
  const charges = isEmployee ? employeeCost(fixed.plus(commission), rates) : null;
  return {
    collaboratorId,
    bond,
    salary: moneyToJson(fixed),
    commission: moneyToJson(commission),
    thirteenth: moneyToJson(charges?.thirteenth ?? ZERO),
    vacationBonus: moneyToJson(charges?.vacationBonus ?? ZERO),
    fgts: moneyToJson(charges?.fgts ?? ZERO),
    socialSecurity: moneyToJson(charges?.socialSecurity ?? ZERO),
    total: moneyToJson(charges?.total ?? commission),
  };
}
