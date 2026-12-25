import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import type { RevenueActivity } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { CompaniesService, ProfilesService } from '../../enterprise/index.ts';
import { CategoriesService, ResultService } from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { useOfLimit } from '../mei-limit/mei-limit.ts';

const ZERO = new Prisma.Decimal(0);

/**
 * Primeiro ano em que juros e multas por atraso do cliente são receita bruta: Resolução CGSN
 * 140/2018, art. 2º, § 4º, na redação da Resolução CGSN 190/2026. Até 2026, o § 5º os exclui.
 */
const LATE_FEES_SINCE = 2027;

export interface Classification {
  /** Ano a partir do qual vale. Os anteriores não mudam. */
  fromYear: number;
  activity: RevenueActivity;
}

type Amounts = Record<RevenueActivity | 'PENDING', Prisma.Decimal>;

const noAmounts = (): Amounts => ({
  COMMERCE: ZERO,
  INDUSTRY: ZERO,
  SERVICE: ZERO,
  NOT_GROSS_REVENUE: ZERO,
  PENDING: ZERO,
});

@Injectable()
export class GrossRevenueService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(ProfilesService) private readonly profiles: ProfilesService,
    @Inject(CategoriesService) private readonly categories: CategoriesService,
    @Inject(ResultService) private readonly result: ResultService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /**
   * Receita bruta de cada mês do ano, pela data da venda e não pela do recebimento. A venda
   * cancelada sai do mês original. A receita de categoria sem classificação não é ignorada nem
   * presumida: aparece à parte, como pendente. O desconto dado no pagamento não reduz a receita,
   * porque a lei só exclui o desconto incondicional, que já vem abatido no valor da venda.
   *
   * Fonte: LC 123/2006, art. 3º, § 1º, e Resolução CGSN 140/2018, art. 2º, consultadas em
   * 24/12/2026. Falta a revisão de um contador.
   */
  year(tenantId: string, companyId: string, year: number) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const categories = await this.categories.income(tx, tenantId, companyId);
      const activities = await this.#activities(tx, tenantId, companyId, year);
      const income = await this.result.yearIncome(tx, tenantId, companyId, year);
      if (year >= LATE_FEES_SINCE) {
        income.push(...(await this.result.yearLateFees(tx, tenantId, companyId, year)));
      }

      const total = noAmounts();
      const months = new Map(
        Array.from({ length: 12 }, (_, index) => [
          `${year}-${String(index + 1).padStart(2, '0')}`,
          noAmounts(),
        ]),
      );
      const byCategory = new Map<string, Prisma.Decimal>();
      for (const { categoryId, month, amount } of income) {
        const activity = activities.get(categoryId) ?? 'PENDING';
        const amounts = months.get(month)!;
        amounts[activity] = amounts[activity].plus(amount);
        total[activity] = total[activity].plus(amount);
        byCategory.set(categoryId, (byCategory.get(categoryId) ?? ZERO).plus(amount));
      }

      return {
        ...toView(total),
        goods: moneyToJson(total.COMMERCE.plus(total.INDUSTRY)),
        meiLimit: await this.#meiLimit(tx, tenantId, companyId, year, grossRevenue(total)),
        months: [...months].map(([month, amounts]) => ({ month, ...toView(amounts) })),
        categories: categories
          .filter(({ id, archived }) => !archived || byCategory.has(id))
          .map(({ id, name, archived }) => ({
            id,
            name,
            archived,
            activity: activities.get(id) ?? null,
            amount: moneyToJson(byCategory.get(id) ?? ZERO),
          })),
      };
    });
  }

  /** Diz como a categoria conta a partir de um ano. Repetir o mesmo pedido não muda nada. */
  async classify(
    { tenantId, companyId, userId }: { tenantId: string; companyId: string; userId: string },
    categoryId: string,
    { fromYear, activity }: Classification,
  ): Promise<void> {
    await this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const categories = await this.categories.income(tx, tenantId, companyId);
      if (!categories.some(({ id }) => id === categoryId)) {
        throw new NotFoundException('Categoria de receita não encontrada.');
      }
      const key = { tenantId, categoryId, fromYear };
      const current = await tx.revenueClassification.findUnique({
        where: { tenantId_categoryId_fromYear: key },
      });
      if (current?.activity === activity) return;
      await tx.revenueClassification.upsert({
        where: { tenantId_categoryId_fromYear: key },
        create: { ...key, companyId, activity },
        update: { activity },
      });
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: 'REVENUE_CATEGORY_CLASSIFIED',
        subjectId: categoryId,
      });
    });
  }

  /** `null` se a empresa não era MEI no fim do ano ou se não há limite cadastrado para ele. */
  async #meiLimit(
    tx: TenantTransaction,
    tenantId: string,
    companyId: string,
    year: number,
    revenue: Prisma.Decimal,
  ) {
    const startedOn = await this.profiles.meiSince(tx, tenantId, companyId, year);
    const rule = await tx.meiRevenueLimit.findFirst({
      where: { fromYear: { lte: year } },
      orderBy: { fromYear: 'desc' },
    });
    if (!startedOn || !rule) return null;
    const { amount, months, usedPercent, remaining, status } = useOfLimit(
      rule,
      year,
      startedOn,
      revenue,
    );
    return {
      amount: moneyToJson(amount),
      months,
      usedPercent: usedPercent.toFixed(1),
      remaining: moneyToJson(remaining),
      status,
      tolerancePercent: rule.tolerancePercent,
      legalBasis: rule.legalBasis,
      sourceUrl: rule.sourceUrl,
    };
  }

  /** Atividade de cada categoria no ano: vale a classificação mais recente até ele. */
  async #activities(tx: TenantTransaction, tenantId: string, companyId: string, year: number) {
    const classifications = await tx.revenueClassification.findMany({
      where: { tenantId, companyId, fromYear: { lte: year } },
      orderBy: { fromYear: 'asc' },
    });
    return new Map(classifications.map(({ categoryId, activity }) => [categoryId, activity]));
  }
}

const grossRevenue = ({ COMMERCE, INDUSTRY, SERVICE }: Amounts) =>
  COMMERCE.plus(INDUSTRY).plus(SERVICE);

function toView(amounts: Amounts) {
  const { COMMERCE, INDUSTRY, SERVICE, PENDING } = amounts;
  return {
    commerce: moneyToJson(COMMERCE),
    industry: moneyToJson(INDUSTRY),
    service: moneyToJson(SERVICE),
    total: moneyToJson(grossRevenue(amounts)),
    pending: moneyToJson(PENDING),
  };
}
