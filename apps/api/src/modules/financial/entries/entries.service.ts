import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { isUniqueViolation } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { firstDayOfNextMonth, fromDbDate, toDbDate } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { AuditService } from '../../platform/index.ts';
import type { CompanyTarget } from '../registry.ts';

export interface NewEntry {
  id: string;
  accountId: string;
  categoryId: string;
  amount: Prisma.Decimal;
  description: string;
  competenceDate: string;
  paymentDate: string;
}

const RELATED = {
  account: { select: { id: true, name: true } },
  category: { select: { id: true, name: true } },
  reversal: { select: { reason: true, createdAt: true } },
} satisfies Prisma.FinancialEntryInclude;

type EntryWithRelated = Prisma.FinancialEntryGetPayload<{ include: typeof RELATED }>;

@Injectable()
export class EntriesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Lançamentos pagos ou recebidos no mês (AAAA-MM), com os estornados fora dos totais. */
  listMonth(tenantId: string, companyId: string, month: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const where = {
        tenantId,
        companyId,
        paymentDate: {
          gte: toDbDate(`${month}-01`),
          lt: toDbDate(firstDayOfNextMonth(month)),
        },
      };
      const entries = await tx.financialEntry.findMany({
        where,
        include: RELATED,
        orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      });
      const total = async (kind: 'INCOME' | 'EXPENSE') => {
        const { _sum } = await tx.financialEntry.aggregate({
          where: { ...where, kind, reversal: null },
          _sum: { amount: true },
        });
        return moneyToJson(_sum.amount ?? new Prisma.Decimal(0));
      };
      return {
        income: await total('INCOME'),
        expense: await total('EXPENSE'),
        entries: entries.map(toView),
      };
    });
  }

  /** Repetir o pedido com o mesmo `id` e os mesmos dados devolve o lançamento já gravado. */
  async create(target: CompanyTarget, data: NewEntry) {
    try {
      return await this.#createOnce(target, data);
    } catch (error) {
      if (!isUniqueViolation(error, 'FinancialEntry')) throw error;
      // O mesmo pedido chegou duas vezes ao mesmo tempo; agora o lançamento já existe.
      return this.#createOnce(target, data);
    }
  }

  #createOnce({ tenantId, companyId, userId }: CompanyTarget, data: NewEntry) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const existing = await tx.financialEntry.findUnique({
        where: { tenantId_id: { tenantId, id: data.id } },
        include: RELATED,
      });
      if (existing) {
        if (existing.companyId === companyId && isSame(existing, data)) return toView(existing);
        throw new ConflictException(
          'Este lançamento já foi gravado com outros dados. Atualize a página para conferir.',
        );
      }

      const kind = await this.#checkRegistries(tx, tenantId, companyId, data);
      const entry = await tx.financialEntry.create({
        data: {
          ...data,
          tenantId,
          companyId,
          kind,
          competenceDate: toDbDate(data.competenceDate),
          paymentDate: toDbDate(data.paymentDate),
          createdBy: userId,
        },
        include: RELATED,
      });
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: 'FINANCIAL_ENTRY_CREATED',
        subjectId: entry.id,
      });
      return toView(entry);
    });
  }

  /** Confere conta e categoria e devolve o tipo, que vem da categoria. */
  async #checkRegistries(
    tx: TenantTransaction,
    tenantId: string,
    companyId: string,
    data: NewEntry,
  ) {
    const account = await tx.financialAccount.findFirst({
      where: { tenantId, companyId, id: data.accountId },
    });
    if (!account) throw new NotFoundException('Conta não encontrada.');
    if (account.archivedAt) {
      throw new ConflictException('A conta está arquivada. Reative-a ou escolha outra.');
    }
    if (toDbDate(data.paymentDate) < account.openingDate) {
      const [year, month, day] = fromDbDate(account.openingDate).split('-');
      throw new BadRequestException(
        `O pagamento não pode ser anterior ao saldo inicial da conta, de ${day}/${month}/${year}.`,
      );
    }
    const category = await tx.financialCategory.findFirst({
      where: { tenantId, companyId, id: data.categoryId },
    });
    if (!category) throw new NotFoundException('Categoria não encontrada.');
    if (category.archivedAt) {
      throw new ConflictException('A categoria está arquivada. Reative-a ou escolha outra.');
    }
    return category.kind;
  }

  /** Estornar de novo não muda nada e devolve o primeiro estorno. */
  async reverse(target: CompanyTarget, id: string, reason: string) {
    try {
      return await this.#reverseOnce(target, id, reason);
    } catch (error) {
      if (!isUniqueViolation(error, 'FinancialEntryReversal')) throw error;
      return this.#reverseOnce(target, id, reason);
    }
  }

  #reverseOnce({ tenantId, companyId, userId }: CompanyTarget, id: string, reason: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      const entry = await tx.financialEntry.findFirst({
        where: { tenantId, companyId, id },
        include: RELATED,
      });
      if (!entry) throw new NotFoundException('Lançamento não encontrado.');
      if (entry.reversal) return toView(entry);
      const reversal = await tx.financialEntryReversal.create({
        data: { tenantId, entryId: id, reason, createdBy: userId },
      });
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: 'FINANCIAL_ENTRY_REVERSED',
        subjectId: id,
      });
      return toView({ ...entry, reversal });
    });
  }
}

function isSame(entry: EntryWithRelated, data: NewEntry): boolean {
  return (
    entry.accountId === data.accountId &&
    entry.categoryId === data.categoryId &&
    entry.amount.equals(data.amount) &&
    entry.description === data.description &&
    fromDbDate(entry.competenceDate) === data.competenceDate &&
    fromDbDate(entry.paymentDate) === data.paymentDate
  );
}

function toView(entry: EntryWithRelated) {
  return {
    id: entry.id,
    kind: entry.kind,
    amount: moneyToJson(entry.amount),
    description: entry.description,
    competenceDate: fromDbDate(entry.competenceDate),
    paymentDate: fromDbDate(entry.paymentDate),
    account: entry.account,
    category: entry.category,
    reversal: entry.reversal && {
      reason: entry.reversal.reason,
      createdAt: entry.reversal.createdAt.toISOString(),
    },
  };
}
