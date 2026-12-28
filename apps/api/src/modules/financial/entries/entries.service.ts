import { randomUUID } from 'node:crypto';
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
import { ContactsService, roleOf } from '../contacts/contacts.service.ts';
import type { CompanyTarget } from '../registry.ts';
import { type Classification, TitleEditsService } from '../titles/title-edits.service.ts';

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

/** O que se pode trocar depois de registrar. */
export type EntryEdit = Classification & { accountId: string };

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
  title: {
    select: {
      contact: { select: { id: true, name: true } },
      edits: { select: { id: true }, take: 1 },
    },
  },
  edits: { select: { id: true }, take: 1 },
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
    @Inject(TitleEditsService) private readonly titleEdits: TitleEditsService,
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
    return retryOnDuplicate('FinancialEntry', () =>
      this.database.withTenant(target.tenantId, (tx) => this.createIn(tx, target, data)),
    );
  }

  /** Como `create`, dentro de uma transação já aberta. */
  async createIn(tx: TenantTransaction, target: CompanyTarget, data: NewEntry) {
    const { tenantId, companyId } = target;
    await this.companies.requireCompany(tx, tenantId, companyId);
    const repeated = await this.findRepeated(tx, target, data);
    if (repeated) return toView(repeated);
    const { categoryId, contactId } = data;
    const { kind } = await this.categories.requireActive(tx, tenantId, companyId, categoryId);
    if (contactId) {
      await this.contacts.requireActive(tx, tenantId, companyId, contactId, roleOf(kind));
    }
    return toView(await this.record(tx, target, { ...data, kind }));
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
   * Troca a conta, a categoria e o cliente ou fornecedor. O valor e as datas não mudam. Na baixa de
   * um título, a categoria e o cliente são os dele, e por isso mudam lá. Repetir não muda nada.
   */
  edit(target: CompanyTarget, id: string, { accountId, ...classification }: EntryEdit) {
    const { tenantId, userId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      const { titleId } = await requireEntry(tx, target, id);
      if (titleId) await this.titleEdits.edit(tx, target, titleId, classification);
      await tx.$queryRaw`
        SELECT id FROM financial_entry
        WHERE tenant_id = ${tenantId}::uuid AND id = ${id}::uuid FOR UPDATE`;
      const entry = await requireEntry(tx, target, id);
      if (entry.reversal) throw new ConflictException('Este registro foi estornado.');
      const changesAccount = accountId !== entry.accountId;
      if (changesAccount) {
        if (entry.invoicePayment) {
          throw new ConflictException(
            'Troque a conta no pagamento da fatura, e não só nesta compra.',
          );
        }
        const date = fromDbDate(entry.paymentDate);
        await this.accounts.requireUsable(tx, target, accountId, date, 'O pagamento');
      }
      const reclassifies =
        !titleId && (await this.titleEdits.requireChange(tx, target, entry, classification));
      if (!changesAccount && !reclassifies) return toView(entry);
      await tx.financialEdit.create({
        data: {
          tenantId,
          id: randomUUID(),
          entryId: id,
          accountId: entry.accountId,
          categoryId: entry.categoryId,
          contactId: entry.contactId,
          createdBy: userId,
        },
      });
      await tx.financialEntry.update({
        where: { tenantId_id: { tenantId, id } },
        data: { accountId, ...(!titleId && classification) },
      });
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: 'FINANCIAL_ENTRY_EDITED',
        subjectId: id,
      });
      return toView(await requireEntry(tx, target, id));
    });
  }

  /**
   * Estornar de novo não muda nada e devolve o primeiro estorno. Se o lançamento é a baixa de um
   * título, o valor volta a ficar em aberto.
   */
  reverse(target: CompanyTarget, id: string, reason: string) {
    return retryOnDuplicate('FinancialEntryReversal', () =>
      this.database.withTenant(target.tenantId, (tx) => this.reverseIn(tx, target, id, reason)),
    );
  }

  /** Como `reverse`, dentro de uma transação já aberta. */
  async reverseIn(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    id: string,
    reason: string,
  ) {
    const entry = await requireEntry(tx, { tenantId, companyId }, id);
    if (entry.invoicePayment) {
      throw new ConflictException('Estorne o pagamento da fatura do cartão, e não só esta compra.');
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
  }
}

async function requireEntry(
  tx: TenantTransaction,
  { tenantId, companyId }: Omit<CompanyTarget, 'userId'>,
  id: string,
) {
  const entry = await tx.financialEntry.findFirst({
    where: { tenantId, companyId, id },
    include: RELATED,
  });
  if (!entry) throw new NotFoundException('Lançamento não encontrado.');
  return entry;
}

/** Depois de uma edição, a conta, a categoria e o cliente já não são os do primeiro pedido. */
function isSame(entry: EntryWithRelated, data: NewEntry & Partial<SettlementPart>): boolean {
  const edited = entry.edits.length > 0 || !!entry.title?.edits.length;
  return (
    entry.titleId === (data.titleId ?? null) &&
    (edited ||
      (entry.accountId === data.accountId &&
        entry.categoryId === data.categoryId &&
        entry.contactId === data.contactId)) &&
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
