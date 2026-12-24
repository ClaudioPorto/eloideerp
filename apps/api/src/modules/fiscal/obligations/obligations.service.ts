import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { MeiObligation } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { fromDbDate, toDbDate, todayInBrazil } from '../../../shared/time/civil-date.ts';
import { CompaniesService, ProfilesService } from '../../enterprise/index.ts';
import { AuditService } from '../../platform/index.ts';
import { obligationsDueIn } from './obligation.ts';

/**
 * - `DONE`: o usuário informou que cumpriu;
 * - `PENDING`: ainda no prazo;
 * - `PAST_DUE`: o prazo passou sem registro. Pode ter sido cumprida fora do sistema.
 */
export const OBLIGATION_STATUSES = ['DONE', 'PENDING', 'PAST_DUE'] as const;
export type ObligationStatus = (typeof OBLIGATION_STATUSES)[number];

interface Target {
  tenantId: string;
  companyId: string;
  userId: string;
}

@Injectable()
export class ObligationsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(ProfilesService) private readonly profiles: ProfilesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Obrigações que vencem no ano, com o que o usuário já registrou. */
  dueIn(tenantId: string, companyId: string, year: number) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const due = await this.#dueIn(tx, tenantId, companyId, year);
      const records = await tx.meiObligationRecord.findMany({ where: { tenantId, companyId } });
      const done = new Map(
        records.map(({ obligation, period, doneOn }) => [
          `${obligation} ${fromDbDate(period)}`,
          doneOn && fromDbDate(doneOn),
        ]),
      );
      const today = todayInBrazil();
      return due.map(({ rule, period, dueDate }) => {
        const doneOn = done.get(`${rule.obligation} ${period}`) ?? null;
        const status: ObligationStatus = doneOn ? 'DONE' : dueDate < today ? 'PAST_DUE' : 'PENDING';
        return {
          obligation: rule.obligation,
          period,
          dueDate,
          doneOn,
          status,
          sourceName: rule.sourceName,
          sourceUrl: rule.sourceUrl,
        };
      });
    });
  }

  /**
   * Guarda o dia em que o usuário pagou ou entregou; `null` desfaz. Não paga nem transmite nada.
   * Repetir o mesmo pedido não muda nada.
   */
  async mark(
    { tenantId, companyId, userId }: Target,
    obligation: MeiObligation,
    period: string,
    doneOn: string | null,
  ): Promise<void> {
    await this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const year = Number(period.slice(0, 4));
      const due = [
        ...(await this.#dueIn(tx, tenantId, companyId, year)),
        ...(await this.#dueIn(tx, tenantId, companyId, year + 1)),
      ];
      if (!due.some((item) => item.rule.obligation === obligation && item.period === period)) {
        throw new NotFoundException('Esta empresa não tem essa obrigação no período.');
      }

      const key = { tenantId, companyId, obligation, period: toDbDate(period) };
      const where = { tenantId_companyId_obligation_period: key };
      const current = await tx.meiObligationRecord.findUnique({ where });
      if ((current?.doneOn ? fromDbDate(current.doneOn) : null) === doneOn) return;
      const data = { doneOn: doneOn === null ? null : toDbDate(doneOn) };
      await tx.meiObligationRecord.upsert({ where, create: { ...key, ...data }, update: data });
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: doneOn === null ? 'MEI_OBLIGATION_UNMARKED' : 'MEI_OBLIGATION_MARKED',
        subjectId: companyId,
      });
    });
  }

  async #dueIn(tx: TenantTransaction, tenantId: string, companyId: string, year: number) {
    const rules = await tx.meiObligationRule.findMany();
    const periods = await this.profiles.meiPeriods(tx, tenantId, companyId);
    return obligationsDueIn(year, rules, periods);
  }
}
