import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import type { FinancialCategoryKind } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate, monthRange, toDbDate } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { AuditService } from '../../platform/index.ts';
import { AccountsService } from '../accounts/accounts.service.ts';
import { CategoriesService } from '../categories/categories.service.ts';
import { ContactsService } from '../contacts/contacts.service.ts';
import type { CompanyTarget } from '../registry.ts';

export interface NewEntry {
  id: string;
  accountId: string;
  categoryId: string;
  amount: Prisma.Decimal;
  description: string;
  competenceDate: string;
  paymentDate: string;
  contactId: string | null;
}

/** O que só a baixa de um título tem. */
interface SettlementPart {
  titleId: string;
  /** Juros e multa, já incluídos em `amount`. */
  lateFee: Prisma.Decimal;
  /** Abatido do título, fora de `amount`. */
  discount: Prisma.Decimal;
}

/** Lançamento pronto para gravar. Com `titleId`, é a baixa de um título. */
type EntryRecord = NewEntry & Partial<SettlementPart> & { kind: FinancialCategoryKind };

const RELATED = {
  account: { select: { id: true, name: true } },
  category: { select: { id: true, name: true } },
  contact: { select: { id: true, name: true } },
  invoicePayment: {
    select: { id: true, dueDate: true, card: { select: { id: true, name: true } } },
  },
  title: { select: { contact: { select: { id: true, name: true } } } },
  reversal: { select: { reason: true, createdAt: true } },
} satisfies Prisma.FinancialEntryInclude;

type EntryWithRelated = Prisma.FinancialEntryGetPayload<{ include: typeof RELATED }>;

@Injectable()
export class EntriesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(CategoriesService) private readonly categories: CategoriesService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Lançamentos pagos ou recebidos no mês (AAAA-MM), com os estornados fora dos totais. */
  listMonth(tenantId: string, companyId: string, month: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const where = {
        tenantId,
        companyId,
        paymentDate: monthRange(month),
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
  create(target: CompanyTarget, data: NewEntry) {
    const { tenantId, companyId } = target;
    return retryOnDuplicate('FinancialEntry', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await this.companies.requireCompany(tx, tenantId, companyId);
        const repeated = await this.findRepeated(tx, target, data);
        if (repeated) return toView(repeated);
        const { categoryId, contactId } = data;
        const { kind } = await this.categories.requireActive(tx, tenantId, companyId, categoryId);
        if (contactId) await this.contacts.requireActive(tx, tenantId, companyId, contactId);
        return toView(await this.record(tx, target, { ...data, kind }));
      }),
    );
  }

  /** Lançamento já gravado por este mesmo pedido. Recusa o `id` usado com outros dados. */
  async findRepeated(
    tx: TenantTransaction,
    { tenantId, companyId }: CompanyTarget,
    data: NewEntry & Partial<SettlementPart>,
  ) {
    const existing = await tx.financialEntry.findUnique({
      where: { tenantId_id: { tenantId, id: data.id } },
      include: RELATED,
    });
    if (existing && !(existing.companyId === companyId && isSame(existing, data))) {
      throw new ConflictException(
        'Este lançamento já foi gravado com outros dados. Atualize a página para conferir.',
      );
    }
    return existing;
  }

  /** Confere a conta, grava o lançamento e o registra na auditoria, na transação de quem chama. */
  async record(tx: TenantTransaction, target: CompanyTarget, data: EntryRecord) {
    const { tenantId, companyId, userId } = target;
    const { accountId, paymentDate } = data;
    await this.accounts.requireUsable(tx, target, accountId, paymentDate, 'O pagamento');
    const entry = await tx.financialEntry.create({
      data: {
        ...data,
        tenantId,
        companyId,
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
    return entry;
  }

  /**
   * Estornar de novo não muda nada e devolve o primeiro estorno. Se o lançamento é a baixa de um
   * título, o valor volta a ficar em aberto.
   */
  reverse(target: CompanyTarget, id: string, reason: string) {
    return retryOnDuplicate('FinancialEntryReversal', () => this.#reverseOnce(target, id, reason));
  }

  #reverseOnce({ tenantId, companyId, userId }: CompanyTarget, id: string, reason: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      const entry = await tx.financialEntry.findFirst({
        where: { tenantId, companyId, id },
        include: RELATED,
      });
      if (!entry) throw new NotFoundException('Lançamento não encontrado.');
      if (entry.invoicePayment) {
        throw new ConflictException(
          'Estorne o pagamento da fatura do cartão, e não só esta compra.',
        );
      }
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

function isSame(entry: EntryWithRelated, data: NewEntry & Partial<SettlementPart>): boolean {
  return (
    entry.titleId === (data.titleId ?? null) &&
    entry.accountId === data.accountId &&
    entry.categoryId === data.categoryId &&
    entry.contactId === data.contactId &&
    entry.amount.equals(data.amount) &&
    entry.lateFee.equals(data.lateFee ?? 0) &&
    entry.discount.equals(data.discount ?? 0) &&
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
    contact: entry.contact ?? entry.title?.contact ?? null,
    titleId: entry.titleId,
    invoicePayment: entry.invoicePayment && {
      ...entry.invoicePayment,
      dueDate: fromDbDate(entry.invoicePayment.dueDate),
    },
    reversal: entry.reversal && {
      reason: entry.reversal.reason,
      createdAt: entry.reversal.createdAt.toISOString(),
    },
  };
}
