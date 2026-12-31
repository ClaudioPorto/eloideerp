import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { MeiObligation } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { fromDbDate, toDbDate, todayInBrazil } from '../../../shared/time/civil-date.ts';
import { CompaniesService, ProfilesService } from '../../enterprise/index.ts';
import { AuditService } from '../../platform/index.ts';
import { obligationKey, obligationsDueIn } from './obligation.ts';

/**
 * - `DONE`: o usuário informou que cumpriu;
 * - `PENDING`: ainda no prazo;
 * - `PAST_DUE`: o prazo passou sem registro. Pode ter sido cumprida fora do sistema.
 */
export const OBLIGATION_STATUSES = ['DONE', 'PENDING', 'PAST_DUE'] as const;
export type ObligationStatus = (typeof OBLIGATION_STATUSES)[number];

export interface ObligationMark {
  obligation: MeiObligation;
  /** Primeiro dia do mês ou do ano a que se refere. */
  period: string;
  /** `null` desfaz o registro. */
  doneOn: string | null;
}

/** Na virada do ano, o próximo DAS já aparece na lista. */
const SOON_DAYS = 31;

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

  /** Obrigações que vencem no ano, com o que o usuário já registrou. Sem ano, todas até aqui. */
  dueIn(tenantId: string, companyId: string, year?: number) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const today = todayInBrazil();
      const due = year
        ? await this.#dueBetween(tx, tenantId, companyId, year, year)
        : await this.#dueSoFar(tx, tenantId, companyId, today);
      const records = await tx.meiObligationRecord.findMany({ where: { tenantId, companyId } });
      const done = new Map(
        records.map(({ obligation, period, doneOn }) => [
          obligationKey({ obligation, period: fromDbDate(period) }),
          doneOn && fromDbDate(doneOn),
        ]),
      );
      return due.map(({ rule, period, dueDate }) => {
        const { obligation, sourceName, sourceUrl } = rule;
        const doneOn = done.get(obligationKey({ obligation, period })) ?? null;
        const status: ObligationStatus = doneOn ? 'DONE' : dueDate < today ? 'PAST_DUE' : 'PENDING';
        return { obligation, period, dueDate, doneOn, status, sourceName, sourceUrl };
      });
    });
  }

  /**
   * Guarda o dia em que o usuário pagou ou entregou cada uma; `null` desfaz. Não paga nem transmite
   * nada, e não cria despesa. Ou todas mudam, ou nenhuma. Repetir o mesmo pedido não muda nada.
   */
  async mark(
    { tenantId, companyId, userId }: Target,
    marks: readonly ObligationMark[],
  ): Promise<void> {
    await this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const years = marks.map(({ period }) => Number(period.slice(0, 4)));
      // O que se refere a um ano vence nele ou no seguinte.
      const due = await this.#dueBetween(
        tx,
        tenantId,
        companyId,
        Math.min(...years),
        Math.max(...years) + 1,
      );
      const known = new Set(
        due.map(({ rule, period }) => obligationKey({ obligation: rule.obligation, period })),
      );
      if (!marks.every((mark) => known.has(obligationKey(mark)))) {
        throw new NotFoundException('Esta empresa não tem essa obrigação no período.');
      }

      // Um comando só: com o banco longe, um por mês não caberia no tempo da transação.
      const changed = await tx.$queryRaw<{ isDone: boolean }[]>`
        INSERT INTO mei_obligation_record AS record
          (tenant_id, company_id, obligation, period, done_on)
        SELECT ${tenantId}::uuid, ${companyId}::uuid, obligation::mei_obligation, period, done_on
        FROM unnest(
          ${marks.map(({ obligation }) => obligation)}::text[],
          ${marks.map(({ period }) => period)}::date[],
          ${marks.map(({ doneOn }) => doneOn)}::date[]
        ) AS mark (obligation, period, done_on)
        WHERE done_on IS NOT NULL OR EXISTS (
          SELECT FROM mei_obligation_record existing
          WHERE existing.tenant_id = ${tenantId}::uuid AND existing.company_id = ${companyId}::uuid
            AND existing.obligation = mark.obligation::mei_obligation
            AND existing.period = mark.period
        )
        ON CONFLICT (tenant_id, company_id, obligation, period)
        DO UPDATE SET done_on = excluded.done_on
        WHERE record.done_on IS DISTINCT FROM excluded.done_on
        RETURNING done_on IS NOT NULL AS "isDone"`;
      // Um evento por pedido, e não por mês.
      for (const isDone of new Set(changed.map((row) => row.isDone))) {
        await this.audit.record(tx, {
          tenantId,
          userId,
          action: isDone ? 'MEI_OBLIGATION_MARKED' : 'MEI_OBLIGATION_UNMARKED',
          subjectId: companyId,
        });
      }
    });
  }

  /** Da primeira até as que vencem neste ano ou, na virada, nos próximos dias. */
  async #dueSoFar(tx: TenantTransaction, tenantId: string, companyId: string, today: string) {
    const year = Number(today.slice(0, 4));
    const soon = toDbDate(today);
    soon.setUTCDate(soon.getUTCDate() + SOON_DAYS);
    const limit = fromDbDate(soon);
    const due = await this.#dueBetween(tx, tenantId, companyId, null, year + 1);
    return due.filter(({ dueDate }) => dueDate < `${year + 1}-01-01` || dueDate <= limit);
  }

  /** As que vencem de um ano a outro. Sem o primeiro, desde que há regra. */
  async #dueBetween(
    tx: TenantTransaction,
    tenantId: string,
    companyId: string,
    from: number | null,
    to: number,
  ) {
    const rules = await tx.meiObligationRule.findMany();
    const periods = await this.profiles.meiPeriods(tx, tenantId, companyId);
    const first = from ?? Math.min(to, ...rules.map(({ fromYear }) => fromYear));
    return Array.from({ length: to - first + 1 }, (_, index) => first + index).flatMap((year) =>
      obligationsDueIn(year, rules, periods),
    );
  }
}
