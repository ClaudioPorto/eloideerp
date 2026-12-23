import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { firstDayOfNextMonth, fromDbDate, toDbDate } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { AuditService } from '../../platform/index.ts';
import { CategoriesService } from '../categories/categories.service.ts';
import { EntriesService } from '../entries/entries.service.ts';
import type { CompanyTarget } from '../registry.ts';

export interface NewTitle {
  id: string;
  categoryId: string;
  amount: Prisma.Decimal;
  description: string;
  competenceDate: string;
  dueDate: string;
}

/** `id` é o do lançamento que a baixa cria. */
export interface NewSettlement {
  id: string;
  accountId: string;
  amount: Prisma.Decimal;
  paymentDate: string;
}

export type TitleStatus = 'OPEN' | 'SETTLED' | 'CANCELLED';

const REASON = { select: { reason: true, createdAt: true } } as const;

const RELATED = {
  category: { select: { id: true, name: true } },
  cancellation: REASON,
  settlements: {
    select: {
      id: true,
      amount: true,
      paymentDate: true,
      account: { select: { id: true, name: true } },
      reversal: REASON,
    },
    orderBy: [{ paymentDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.FinancialTitleInclude;

type TitleWithRelated = Prisma.FinancialTitleGetPayload<{ include: typeof RELATED }>;

const ZERO = new Prisma.Decimal(0);

@Injectable()
export class TitlesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(CategoriesService) private readonly categories: CategoriesService,
    @Inject(EntriesService) private readonly entries: EntriesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Todos os que vencem no mês (AAAA-MM) ou, sem mês, os que estão em aberto. */
  list(tenantId: string, companyId: string, month?: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const titles = await tx.financialTitle.findMany({
        where: {
          tenantId,
          companyId,
          ...(month
            ? {
                dueDate: { gte: toDbDate(`${month}-01`), lt: toDbDate(firstDayOfNextMonth(month)) },
              }
            : { id: { in: await openIds(tx, tenantId, companyId) } }),
        },
        include: RELATED,
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
      const open = (kind: 'INCOME' | 'EXPENSE') =>
        moneyToJson(
          titles
            .filter((title) => title.kind === kind)
            .reduce((sum, title) => sum.plus(openAmount(title)), ZERO),
        );
      return {
        receivable: open('INCOME'),
        payable: open('EXPENSE'),
        titles: titles.map(toView),
      };
    });
  }

  /** Repetir o pedido com o mesmo `id` e os mesmos dados devolve o título já gravado. */
  create({ tenantId, companyId, userId }: CompanyTarget, data: NewTitle) {
    return retryOnDuplicate('FinancialTitle', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await this.companies.requireCompany(tx, tenantId, companyId);
        const existing = await tx.financialTitle.findUnique({
          where: { tenantId_id: { tenantId, id: data.id } },
          include: RELATED,
        });
        if (existing) {
          if (existing.companyId === companyId && isSame(existing, data)) return toView(existing);
          throw new ConflictException(
            'Este registro já foi gravado com outros dados. Atualize a página para conferir.',
          );
        }
        const { categoryId } = data;
        const { kind } = await this.categories.requireActive(tx, tenantId, companyId, categoryId);
        const title = await tx.financialTitle.create({
          data: {
            ...data,
            tenantId,
            companyId,
            kind,
            competenceDate: toDbDate(data.competenceDate),
            dueDate: toDbDate(data.dueDate),
            createdBy: userId,
          },
          include: RELATED,
        });
        await this.audit.record(tx, {
          tenantId,
          userId,
          action: 'FINANCIAL_TITLE_CREATED',
          subjectId: title.id,
        });
        return toView(title);
      }),
    );
  }

  /** Repetir o pedido com o mesmo `id` e os mesmos dados não baixa de novo. */
  settle(target: CompanyTarget, titleId: string, data: NewSettlement) {
    return retryOnDuplicate('FinancialEntry', () =>
      this.database.withTenant(target.tenantId, async (tx) => {
        const title = await lockTitle(tx, target, titleId);
        const entry = {
          ...data,
          titleId,
          kind: title.kind,
          categoryId: title.categoryId,
          description: title.description,
          competenceDate: fromDbDate(title.competenceDate),
        };
        if (await this.entries.findRepeated(tx, target, entry)) return toView(title);
        if (title.cancellation) throw new ConflictException('Este registro foi cancelado.');
        const open = openAmount(title);
        if (data.amount.gt(open)) {
          throw new ConflictException(
            open.isZero()
              ? 'Não há mais valor em aberto.'
              : `O valor é maior que o que está em aberto, de R$ ${open.toFixed(2).replace('.', ',')}.`,
          );
        }
        await this.entries.record(tx, target, entry);
        return toView(await requireTitle(tx, target, titleId));
      }),
    );
  }

  /** Cancelar de novo não muda nada e devolve o primeiro cancelamento. */
  cancel(target: CompanyTarget, titleId: string, reason: string) {
    const { tenantId, userId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      const title = await lockTitle(tx, target, titleId);
      if (title.cancellation) return toView(title);
      if (title.settlements.some(({ reversal }) => !reversal)) {
        throw new ConflictException('Estorne os pagamentos registrados antes de cancelar.');
      }
      const cancellation = await tx.financialTitleCancellation.create({
        data: { tenantId, titleId, reason, createdBy: userId },
      });
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: 'FINANCIAL_TITLE_CANCELLED',
        subjectId: titleId,
      });
      return toView({ ...title, cancellation });
    });
  }
}

async function requireTitle(
  tx: TenantTransaction,
  { tenantId, companyId }: CompanyTarget,
  id: string,
) {
  const title = await tx.financialTitle.findFirst({
    where: { tenantId, companyId, id },
    include: RELATED,
  });
  if (!title) throw new NotFoundException('Registro não encontrado.');
  return title;
}

/**
 * Lê o título depois de esperar outra baixa ou cancelamento dele terminar: o valor em aberto não
 * muda até o fim da transação, a não ser por estorno, que só o aumenta. `FOR UPDATE` exigiria dar
 * à aplicação permissão para alterar títulos.
 */
async function lockTitle(tx: TenantTransaction, target: CompanyTarget, id: string) {
  const key = `financial_title:${target.tenantId}:${id}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  return requireTitle(tx, target, id);
}

async function openIds(tx: TenantTransaction, tenantId: string, companyId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT t.id FROM financial_title t
    WHERE t.tenant_id = ${tenantId}::uuid AND t.company_id = ${companyId}::uuid
      AND NOT EXISTS (
        SELECT 1 FROM financial_title_cancellation c
        WHERE c.tenant_id = t.tenant_id AND c.title_id = t.id)
      AND t.amount > (
        SELECT coalesce(sum(e.amount), 0) FROM financial_entry e
        WHERE e.tenant_id = t.tenant_id AND e.title_id = t.id
          AND NOT EXISTS (
            SELECT 1 FROM financial_entry_reversal r
            WHERE r.tenant_id = e.tenant_id AND r.entry_id = e.id))`;
  return rows.map(({ id }) => id);
}

function openAmount({ amount, settlements, cancellation }: TitleWithRelated): Prisma.Decimal {
  if (cancellation) return ZERO;
  return settlements
    .filter(({ reversal }) => !reversal)
    .reduce((open, settlement) => open.minus(settlement.amount), amount);
}

function isSame(title: TitleWithRelated, data: NewTitle): boolean {
  return (
    title.categoryId === data.categoryId &&
    title.amount.equals(data.amount) &&
    title.description === data.description &&
    fromDbDate(title.competenceDate) === data.competenceDate &&
    fromDbDate(title.dueDate) === data.dueDate
  );
}

function toView(title: TitleWithRelated) {
  const open = openAmount(title);
  const status: TitleStatus = title.cancellation ? 'CANCELLED' : open.isZero() ? 'SETTLED' : 'OPEN';
  return {
    id: title.id,
    kind: title.kind,
    status,
    amount: moneyToJson(title.amount),
    openAmount: moneyToJson(open),
    description: title.description,
    competenceDate: fromDbDate(title.competenceDate),
    dueDate: fromDbDate(title.dueDate),
    category: title.category,
    settlements: title.settlements.map(({ id, amount, paymentDate, account, reversal }) => ({
      id,
      amount: moneyToJson(amount),
      paymentDate: fromDbDate(paymentDate),
      account,
      reversal: reasonToView(reversal),
    })),
    cancellation: reasonToView(title.cancellation),
  };
}

const reasonToView = (record: { reason: string; createdAt: Date } | null) =>
  record && { reason: record.reason, createdAt: record.createdAt.toISOString() };
