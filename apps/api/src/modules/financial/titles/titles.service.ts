import { randomUUID } from 'node:crypto';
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
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate, monthRange, toDbDate } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { AuditService } from '../../platform/index.ts';
import { CardsService } from '../cards/cards.service.ts';
import { CategoriesService } from '../categories/categories.service.ts';
import { ContactsService } from '../contacts/contacts.service.ts';
import { EntriesService } from '../entries/entries.service.ts';
import type { CompanyTarget } from '../registry.ts';
import { RecurringTitlesService } from '../recurring/recurring-titles.service.ts';
import { dayInMonth, dueDateAfter, splitAmount } from './installments.ts';
import { type Classification, TitleEditsService } from './title-edits.service.ts';
import { lockTitles } from './title-lock.ts';

export interface NewTitle {
  id: string;
  categoryId: string;
  amount: Prisma.Decimal;
  description: string;
  competenceDate: string;
  dueDate: string;
  contactId: string | null;
  /** Compra no cartão. `dueDate` é o vencimento da fatura em que ela entra. */
  cardId: string | null;
}

/** `id` é o da primeira parcela, `amount` é o total e `dueDate` é o primeiro vencimento. */
export interface NewInstallments extends NewTitle {
  installments: number;
}

/** `id` é o do lançamento que a baixa cria. */
export interface NewSettlement {
  id: string;
  accountId: string;
  /** Dinheiro que entrou ou saiu da conta, já com os juros e sem o desconto. */
  amount: Prisma.Decimal;
  lateFee: Prisma.Decimal;
  discount: Prisma.Decimal;
  paymentDate: string;
}

/** `id` é o do título que fica no lugar. */
export interface AmountChange {
  id: string;
  amount: Prisma.Decimal;
}

export type TitleStatus = 'OPEN' | 'SETTLED' | 'CANCELLED';

const REASON = { select: { reason: true, createdAt: true } } as const;

const RELATED = {
  category: { select: { id: true, name: true } },
  contact: { select: { id: true, name: true } },
  card: { select: { id: true, name: true } },
  cancellation: REASON,
  edits: { select: { id: true }, take: 1 },
  settlements: {
    select: {
      id: true,
      amount: true,
      lateFee: true,
      discount: true,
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
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(CardsService) private readonly cards: CardsService,
    @Inject(RecurringTitlesService) private readonly recurring: RecurringTitlesService,
    @Inject(EntriesService) private readonly entries: EntriesService,
    @Inject(TitleEditsService) private readonly edits: TitleEditsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Todos os que vencem no mês (AAAA-MM) ou, sem mês, os que estão em aberto. */
  list(
    tenantId: string,
    companyId: string,
    { month, contactId }: { month?: string | undefined; contactId?: string | undefined },
  ) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      await this.recurring.createDue(tx, tenantId, companyId);
      const titles = await tx.financialTitle.findMany({
        where: {
          tenantId,
          companyId,
          // A compra no cartão é devida ao cartão, e não a quem vendeu.
          ...(contactId && { contactId, cardId: null }),
          ...(month
            ? {
                dueDate: monthRange(month),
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

  /** Os em aberto que são pagos um a um. A compra no cartão fica de fora: ela é paga na fatura. */
  async openIn(tx: TenantTransaction, tenantId: string, companyId: string) {
    await this.recurring.createDue(tx, tenantId, companyId);
    const titles = await tx.financialTitle.findMany({
      where: {
        tenantId,
        companyId,
        cardId: null,
        id: { in: await openIds(tx, tenantId, companyId) },
      },
      include: RELATED,
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
    return titles.map(toView);
  }

  /** Repetir o pedido com o mesmo `id` e os mesmos dados devolve o título já gravado. */
  create(target: CompanyTarget, data: NewTitle) {
    return retryOnDuplicate('FinancialTitle', () =>
      this.database.withTenant(target.tenantId, (tx) => this.createIn(tx, target, data)),
    );
  }

  /** Como `create`, dentro de uma transação já aberta. */
  async createIn(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    data: NewTitle,
  ) {
    await this.companies.requireCompany(tx, tenantId, companyId);
    const existing = await tx.financialTitle.findUnique({
      where: { tenantId_id: { tenantId, id: data.id } },
      include: RELATED,
    });
    if (existing) {
      if (existing.companyId === companyId && isSame(existing, data)) return toView(existing);
      throw repeatedId();
    }
    const { kind } = await this.#requireReferences(tx, { tenantId, companyId }, data);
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
  }

  /**
   * Divide o valor em títulos que vencem um por mês. Todos ficam com a data da venda ou da compra,
   * e por isso ela conta inteira no resultado daquele mês. Repetir o pedido não duplica.
   */
  createInstallments(target: CompanyTarget, data: NewInstallments) {
    return retryOnDuplicate('FinancialTitle', () =>
      this.database.withTenant(target.tenantId, (tx) =>
        this.createInstallmentsIn(tx, target, data),
      ),
    );
  }

  /** Como `createInstallments`, dentro de uma transação já aberta. */
  async createInstallmentsIn(
    tx: TenantTransaction,
    target: CompanyTarget,
    { installments: count, ...data }: NewInstallments,
  ) {
    await this.companies.requireCompany(tx, target.tenantId, target.companyId);
    const card = data.cardId ? await this.cards.requireCard(tx, target, data.cardId) : null;
    const schedule = splitAmount(data.amount, count).map((amount, index) => ({
      amount,
      dueDate: card
        ? dayInMonth(data.dueDate.slice(0, 7), card.dueDay, index)
        : dueDateAfter(data.dueDate, index),
    }));
    return this.createScheduleIn(tx, target, data, schedule);
  }

  /** Parcelas com o vencimento e o valor de cada uma, em ordem de vencimento. */
  async createScheduleIn(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    data: NewTitle,
    schedule: { dueDate: string; amount: Prisma.Decimal }[],
  ) {
    await this.companies.requireCompany(tx, tenantId, companyId);
    const { id: planId, description } = data;
    const count = schedule.length;
    const parts = schedule.map((part, index) => ({
      ...data,
      ...part,
      id: index === 0 ? planId : randomUUID(),
      description: `${description} (${index + 1}/${count})`,
    }));
    const existing = await tx.financialTitle.findMany({
      where: { tenantId, OR: [{ id: planId }, { installmentPlanId: planId }] },
      include: RELATED,
      orderBy: { dueDate: 'asc' },
    });
    if (existing.length > 0) {
      const same =
        existing.length === count &&
        existing.every((title, i) => title.companyId === companyId && isSame(title, parts[i]!));
      if (same) return existing.map(toView);
      throw repeatedId();
    }
    const { kind } = await this.#requireReferences(tx, { tenantId, companyId }, data);
    await tx.financialTitle.createMany({
      data: parts.map((part) => ({
        ...part,
        tenantId,
        companyId,
        kind,
        installmentPlanId: planId,
        competenceDate: toDbDate(part.competenceDate),
        dueDate: toDbDate(part.dueDate),
        createdBy: userId,
      })),
    });
    await this.audit.record(tx, {
      tenantId,
      userId,
      action: 'FINANCIAL_INSTALLMENTS_CREATED',
      subjectId: planId,
    });
    return (await findInstallments(tx, { tenantId, companyId }, planId)).map(toView);
  }

  /**
   * Cancela as parcelas que ainda não foram canceladas, todas ou nenhuma. Repetir não muda nada.
   */
  cancelInstallments(target: CompanyTarget, planId: string, reason: string) {
    return this.database.withTenant(target.tenantId, (tx) =>
      this.cancelInstallmentsIn(tx, target, planId, reason),
    );
  }

  /** Como `cancelInstallments`, dentro de uma transação já aberta. */
  async cancelInstallmentsIn(
    tx: TenantTransaction,
    target: CompanyTarget,
    planId: string,
    reason: string,
  ) {
    const { tenantId, userId } = target;
    const ids = (await findInstallments(tx, target, planId)).map(({ id }) => id);
    if (ids.length === 0) throw new NotFoundException('Registro não encontrado.');
    await lockTitles(tx, tenantId, ids);
    const titles = await findInstallments(tx, target, planId);
    const active = titles.filter(({ cancellation }) => !cancellation);
    if (active.length === 0) return titles.map(toView);
    if (active.some(hasPayments)) {
      throw new ConflictException(
        'Há parcela com pagamento registrado. Estorne os pagamentos ou cancele só as outras parcelas.',
      );
    }
    await tx.financialTitleCancellation.createMany({
      data: active.map(({ id }) => ({ tenantId, titleId: id, reason, createdBy: userId })),
    });
    await this.audit.record(tx, {
      tenantId,
      userId,
      action: 'FINANCIAL_INSTALLMENTS_CANCELLED',
      subjectId: planId,
    });
    return (await findInstallments(tx, target, planId)).map(toView);
  }

  /** Confere o que o título referencia. O tipo vem da categoria. */
  async #requireReferences(
    tx: TenantTransaction,
    { tenantId, companyId }: Omit<CompanyTarget, 'userId'>,
    { categoryId, contactId, cardId, dueDate }: Omit<NewTitle, 'id'>,
  ) {
    const { kind } = await this.categories.requireActive(tx, tenantId, companyId, categoryId);
    if (contactId) {
      await this.contacts.requireParty(tx, tenantId, companyId, contactId, kind);
    }
    if (cardId) {
      if (kind !== 'EXPENSE') {
        throw new BadRequestException('O cartão de crédito só vale para saídas.');
      }
      await this.cards.requireUsable(tx, { tenantId, companyId }, cardId, dueDate);
    }
    return { kind };
  }

  /** Repetir o pedido com o mesmo `id` e os mesmos dados não baixa de novo. */
  settle(target: CompanyTarget, titleId: string, data: NewSettlement) {
    return retryOnDuplicate('FinancialEntry', () =>
      this.database.withTenant(target.tenantId, (tx) => this.settleIn(tx, target, titleId, data)),
    );
  }

  /** Como `settle`, dentro de uma transação já aberta. */
  async settleIn(
    tx: TenantTransaction,
    target: CompanyTarget,
    titleId: string,
    data: NewSettlement,
  ) {
    const title = await lockTitle(tx, target, titleId);
    const entry = {
      ...data,
      titleId,
      // Vale o do título.
      contactId: null,
      kind: title.kind,
      categoryId: title.categoryId,
      description: title.description,
      competenceDate: fromDbDate(title.competenceDate),
    };
    if (await this.entries.findRepeated(tx, target, entry)) return toView(title);
    if (title.cancellation) throw new ConflictException('Este registro foi cancelado.');
    if (title.cardId) {
      throw new ConflictException('Esta compra é paga junto com a fatura do cartão.');
    }
    const open = openAmount(title);
    if (settledAmount(data).gt(open)) {
      throw new ConflictException(
        open.isZero()
          ? 'Não há mais valor em aberto.'
          : `O valor é maior que o que está em aberto, de R$ ${open.toFixed(2).replace('.', ',')}. Se houve juros ou multa, informe quanto.`,
      );
    }
    await this.entries.record(tx, target, entry);
    return toView(await requireTitle(tx, target, titleId));
  }

  /**
   * Troca o valor de um título sem pagamento, como a conta de luz que veio diferente. O registro
   * original não é reescrito: ele é cancelado, e outro, com o valor certo, fica no lugar. Repetir o
   * pedido com o mesmo `id` devolve o que já ficou no lugar.
   */
  changeAmount(target: CompanyTarget, titleId: string, data: AmountChange) {
    const { tenantId, userId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      const title = await lockTitle(tx, target, titleId);
      const existing = await tx.financialTitle.findUnique({
        where: { tenantId_id: { tenantId, id: data.id } },
        include: RELATED,
      });
      if (existing) {
        const replaced = { ...title, amount: data.amount };
        if (title.cancellation && isSame(existing, toData(replaced))) return toView(existing);
        throw repeatedId();
      }
      if (title.cancellation) throw new ConflictException('Este registro foi cancelado.');
      if (hasPayments(title)) {
        throw new ConflictException('Estorne os pagamentos registrados antes de mudar o valor.');
      }
      if (title.amount.equals(data.amount)) return toView(title);
      await tx.financialTitleCancellation.create({
        data: { tenantId, titleId, reason: 'Valor alterado', createdBy: userId },
      });
      const { companyId, categoryId, kind, contactId, cardId, description } = title;
      const { competenceDate, dueDate, installmentPlanId, recurringTitleId } = title;
      const replacement = await tx.financialTitle.create({
        data: {
          ...{ ...data, tenantId, companyId, categoryId, kind, contactId, cardId, description },
          ...{ competenceDate, dueDate, installmentPlanId, recurringTitleId, createdBy: userId },
        },
        include: RELATED,
      });
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: 'FINANCIAL_TITLE_CHANGED',
        subjectId: replacement.id,
      });
      return toView(replacement);
    });
  }

  /** Troca a categoria e o cliente ou fornecedor, também dos pagamentos e das outras parcelas. */
  edit(target: CompanyTarget, titleId: string, data: Classification) {
    return this.database.withTenant(target.tenantId, async (tx) => {
      await this.edits.edit(tx, target, titleId, data);
      return toView(await requireTitle(tx, target, titleId));
    });
  }

  /** Cancelar de novo não muda nada e devolve o primeiro cancelamento. */
  cancel(target: CompanyTarget, titleId: string, reason: string) {
    return this.database.withTenant(target.tenantId, (tx) =>
      this.cancelIn(tx, target, titleId, reason),
    );
  }

  /** Como `cancel`, dentro de uma transação já aberta. */
  async cancelIn(tx: TenantTransaction, target: CompanyTarget, titleId: string, reason: string) {
    const { tenantId, userId } = target;
    const title = await lockTitle(tx, target, titleId);
    if (title.cancellation) return toView(title);
    if (hasPayments(title)) {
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
  }

  /** Cancela a compra inteira a partir da primeira parcela, ou o título único. */
  async cancelPurchaseIn(
    tx: TenantTransaction,
    target: CompanyTarget,
    titleId: string,
    reason: string,
  ) {
    const { installmentPlanId } = await requireTitle(tx, target, titleId);
    if (installmentPlanId) {
      await this.cancelInstallmentsIn(tx, target, installmentPlanId, reason);
    } else {
      await this.cancelIn(tx, target, titleId, reason);
    }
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
  await lockTitles(tx, target.tenantId, [id]);
  return requireTitle(tx, target, id);
}

function findInstallments(
  tx: TenantTransaction,
  { tenantId, companyId }: Omit<CompanyTarget, 'userId'>,
  planId: string,
) {
  return tx.financialTitle.findMany({
    where: { tenantId, companyId, installmentPlanId: planId },
    include: RELATED,
    orderBy: { dueDate: 'asc' },
  });
}

const repeatedId = () =>
  new ConflictException(
    'Este registro já foi gravado com outros dados. Atualize a página para conferir.',
  );

const hasPayments = ({ settlements }: TitleWithRelated): boolean =>
  settlements.some(({ reversal }) => !reversal);

async function openIds(tx: TenantTransaction, tenantId: string, companyId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT t.id FROM financial_title t
    WHERE t.tenant_id = ${tenantId}::uuid AND t.company_id = ${companyId}::uuid
      AND NOT EXISTS (
        SELECT 1 FROM financial_title_cancellation c
        WHERE c.tenant_id = t.tenant_id AND c.title_id = t.id)
      AND t.amount > (
        SELECT coalesce(sum(e.amount - e.late_fee + e.discount), 0) FROM financial_entry e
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
    .reduce((open, settlement) => open.minus(settledAmount(settlement)), amount);
}

/** Quanto a baixa abate do título: os juros não abatem, e o desconto abate sem ser pago. */
export const settledAmount = ({
  amount,
  lateFee,
  discount,
}: Pick<NewSettlement, 'amount' | 'lateFee' | 'discount'>): Prisma.Decimal =>
  amount.minus(lateFee).plus(discount);

/** Depois de uma edição, a categoria e o cliente já não são os do primeiro pedido. */
function isSame(title: TitleWithRelated, data: NewTitle): boolean {
  return (
    (title.edits.length > 0 ||
      (title.categoryId === data.categoryId && title.contactId === data.contactId)) &&
    title.cardId === data.cardId &&
    title.amount.equals(data.amount) &&
    title.description === data.description &&
    fromDbDate(title.competenceDate) === data.competenceDate &&
    fromDbDate(title.dueDate) === data.dueDate
  );
}

const toData = ({ competenceDate, dueDate, ...title }: TitleWithRelated): NewTitle => ({
  ...title,
  competenceDate: fromDbDate(competenceDate),
  dueDate: fromDbDate(dueDate),
});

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
    installmentPlanId: title.installmentPlanId,
    recurringTitleId: title.recurringTitleId,
    category: title.category,
    contact: title.contact,
    card: title.card,
    settlements: title.settlements.map((settlement) => ({
      id: settlement.id,
      amount: moneyToJson(settlement.amount),
      lateFee: moneyToJson(settlement.lateFee),
      discount: moneyToJson(settlement.discount),
      paymentDate: fromDbDate(settlement.paymentDate),
      account: settlement.account,
      reversal: reasonToView(settlement.reversal),
    })),
    cancellation: reasonToView(title.cancellation),
  };
}

const reasonToView = (record: { reason: string; createdAt: Date } | null) =>
  record && { reason: record.reason, createdAt: record.createdAt.toISOString() };
