import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import type { FinancialAccountModel } from '../../../generated/prisma/models.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { isUniqueViolation, retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import {
  addDays,
  fromDbDate,
  monthRange,
  toDbDate,
  todayInBrazil,
} from '../../../shared/time/civil-date.ts';
import { AuditService } from '../../platform/index.ts';
import { CashFlowService } from '../cash-flow/cash-flow.service.ts';
import { CategoriesService } from '../categories/categories.service.ts';
import { EntriesService } from '../entries/entries.service.ts';
import type { CompanyTarget } from '../registry.ts';
import { TitlesService } from '../titles/titles.service.ts';
import { TransfersService } from '../transfers/transfers.service.ts';
import { CANDIDATE_DAYS, findCandidates, suggestPairs } from './pairing.ts';

export interface StatementLine {
  date: string;
  /** Positivo entra na conta; negativo sai. */
  amount: Prisma.Decimal;
  description: string;
}

export interface NewStatement {
  id: string;
  accountId: string;
  lines: StatementLine[];
  /** Saldo que o arquivo traz, no fim do dia. */
  balance: { amount: Prisma.Decimal; date: string } | null;
}

export type RecordKind = 'ENTRY' | 'TRANSFER' | 'INVOICE_PAYMENT';

export interface LineMatch {
  lineId: string;
  kind: RecordKind;
  recordId: string;
}

/** `id` é o do lançamento que nasce da linha. */
export interface LineEntry {
  id: string;
  categoryId: string;
  contactId: string | null;
  description: string;
}

/** `id` é o da transferência que nasce da linha. */
export interface LineTransfer {
  id: string;
  otherAccountId: string;
}

/** `id` é o do pagamento que nasce da linha. */
export interface LineSettlement {
  id: string;
  titleId: string;
}

export type LineStatus = 'PENDING' | 'MATCHED' | 'IGNORED';

/** Movimento já registrado na conta, do jeito que o banco o mostraria. */
interface RecordView {
  kind: RecordKind;
  id: string;
  description: string;
  date: string;
  amount: string;
}

const LINKS = {
  ENTRY: 'entryId',
  TRANSFER: 'transferId',
  INVOICE_PAYMENT: 'invoicePaymentId',
} as const satisfies Record<RecordKind, string>;

interface Answer {
  entryId: string | null;
  transferId: string | null;
  invoicePaymentId: string | null;
  ignoredAt: Date | null;
}

const NO_ANSWER: Answer = {
  entryId: null,
  transferId: null,
  invoicePaymentId: null,
  ignoredAt: null,
};

/** Um pagamento de fatura é estornado inteiro: uma baixa ativa diz por todas. */
const ACTIVE_PAYMENT = {
  entries: { some: { reversal: null } },
} satisfies Prisma.CardInvoicePaymentWhereInput;

const NOTHING = new Prisma.Decimal(0);

const INCLUDE = {
  entry: { include: { reversal: { select: { entryId: true } } } },
  transfer: {
    include: {
      from: { select: { name: true } },
      to: { select: { name: true } },
      reversal: { select: { transferId: true } },
    },
  },
  invoicePayment: {
    include: {
      card: { select: { name: true } },
      entries: { where: { reversal: null }, select: { id: true }, take: 1 },
    },
  },
} satisfies Prisma.BankStatementLineInclude;

type Line = Prisma.BankStatementLineGetPayload<{ include: typeof INCLUDE }>;

/**
 * Confere o extrato do banco com o que está registrado. A linha do extrato só aponta para o
 * registro: estornar ou mudar de conta não precisa saber dela, e a linha volta a ficar sem resposta.
 */
@Injectable()
export class BankStatementsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(EntriesService) private readonly entries: EntriesService,
    @Inject(CategoriesService) private readonly categories: CategoriesService,
    @Inject(TransfersService) private readonly transfers: TransfersService,
    @Inject(TitlesService) private readonly titles: TitlesService,
    @Inject(CashFlowService) private readonly cashFlow: CashFlowService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** As linhas do mês (AAAA-MM) ou, sem mês, todas as que faltam conferir. */
  review(tenantId: string, companyId: string, accountId: string, month?: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      const target = { tenantId, companyId };
      const account = await requireAccount(tx, target, accountId);
      const where = { tenantId, companyId, accountId };
      const statements = await tx.bankStatement.findMany({
        where,
        include: { _count: { select: { lines: true } } },
        orderBy: [{ endDate: 'desc' }, { createdAt: 'desc' }],
      });
      const pending = { ...where, ...unanswered(accountId) };
      const lines = await tx.bankStatementLine.findMany({
        where: month ? { ...where, date: monthRange(month) } : pending,
        include: INCLUDE,
        orderBy: [
          { date: 'desc' },
          { amount: 'asc' },
          { description: 'asc' },
          { occurrence: 'asc' },
        ],
      });
      const open = lines.filter((line) => statusOf(line) === 'PENDING').map(toMovement);
      const covered = statements.map(({ startDate, endDate }) => ({ startDate, endDate }));
      const records = await unlinkedRecords(tx, target, accountId, [
        ...covered.map(({ startDate, endDate }) => ({ gte: startDate, lte: endDate })),
        ...(open.length > 0 ? [candidateRange(open)] : []),
      ]);
      const suggested = suggestPairs(open, records);
      const similar = findCandidates(records);
      const titles =
        open.length > 0
          ? (await this.titles.openIn(tx, tenantId, companyId)).map(
              ({ id, kind, description, contact, dueDate, openAmount }) => ({
                ...{ id, description, contact, date: dueDate },
                amount: kind === 'INCOME' ? openAmount : `-${openAmount}`,
              }),
            )
          : [];
      const payable = findCandidates(titles);
      return {
        statements: statements.map(({ _count, ...statement }) => ({
          id: statement.id,
          startDate: fromDbDate(statement.startDate),
          endDate: fromDbDate(statement.endDate),
          importedAt: statement.createdAt.toISOString(),
          lineCount: _count.lines,
        })),
        pendingCount: await tx.bankStatementLine.count({ where: pending }),
        balance: await this.#compareBalance(tx, account),
        lines: lines.map((line) => {
          const movement = toMovement(line);
          const status = statusOf(line);
          const isPending = status === 'PENDING';
          return {
            ...movement,
            description: line.description,
            status,
            record: status === 'MATCHED' ? recordOf(line) : null,
            suggestedId: isPending ? (suggested.get(line.id) ?? null) : null,
            records: isPending ? similar(movement) : [],
            titles: isPending ? payable(movement) : [],
          };
        }),
        missing: records.filter(({ date }) =>
          covered.some(
            ({ startDate, endDate }) =>
              fromDbDate(startDate) <= date && date <= fromDbDate(endDate),
          ),
        ),
      };
    });
  }

  /** O último saldo que o banco informou e o que o sistema calcula para o mesmo dia. */
  async #compareBalance(tx: TenantTransaction, account: FinancialAccountModel) {
    const { tenantId, companyId, id: accountId } = account;
    const latest = await tx.bankStatement.findFirst({
      where: { tenantId, companyId, accountId, balanceDate: { not: null } },
      orderBy: [{ balanceDate: 'desc' }, { createdAt: 'desc' }],
    });
    if (!latest?.balance || !latest.balanceDate) return null;
    const date = fromDbDate(latest.balanceDate);
    const recorded = await this.cashFlow.balanceIn(tx, account, date);
    return {
      date,
      bank: moneyToJson(latest.balance),
      recorded: moneyToJson(recorded),
      difference: moneyToJson(latest.balance.minus(recorded)),
    };
  }

  /**
   * Guarda as linhas que ainda não estavam na conta. Dois extratos podem ter dias em comum. As
   * anteriores ao saldo inicial e as futuras ficam de fora: não há o que registrar nelas.
   */
  import(target: CompanyTarget, { id, accountId, lines, balance }: NewStatement) {
    const { tenantId, companyId, userId } = target;
    return retryOnDuplicate('BankStatement', () =>
      this.database.withTenant(tenantId, async (tx) => {
        const account = await requireAccount(tx, target, accountId);
        const today = todayInBrazil();
        const opening = fromDbDate(account.openingDate);
        const usable = lines.filter(({ date }) => date >= opening && date <= today);
        const result = (added: number) => ({
          added,
          repeated: usable.length - added,
          skipped: lines.length - usable.length,
        });
        const existing = await tx.bankStatement.findUnique({
          where: { tenantId_id: { tenantId, id } },
          include: { _count: { select: { lines: true } } },
        });
        if (existing) {
          if (existing.companyId === companyId && existing.accountId === accountId) {
            return result(existing._count.lines);
          }
          throw new ConflictException('Este extrato já foi importado para outra conta.');
        }
        if (account.archivedAt) {
          throw new ConflictException(`A conta ${account.name} está arquivada. Reative-a antes.`);
        }
        if (usable.length === 0) {
          const [year, month, day] = opening.split('-');
          throw new BadRequestException(
            `Todos os movimentos deste extrato são anteriores ao saldo inicial da conta ${account.name}, de ${day}/${month}/${year}, ou ainda não aconteceram.`,
          );
        }
        const dates = usable.map(({ date }) => date).sort();
        await tx.bankStatement.create({
          data: {
            tenantId,
            id,
            companyId,
            accountId,
            startDate: toDbDate(dates[0]!),
            endDate: toDbDate(dates.at(-1)!),
            balance: balance?.amount ?? null,
            // Alguns bancos põem a data em que o arquivo foi pedido, já no dia seguinte.
            balanceDate: balance && toDbDate(balance.date < today ? balance.date : today),
            createdBy: userId,
          },
        });
        const { count } = await tx.bankStatementLine.createMany({
          data: numberRepeated(usable).map((line) => ({
            ...line,
            tenantId,
            id: randomUUID(),
            companyId,
            accountId,
            statementId: id,
            date: toDbDate(line.date),
          })),
          skipDuplicates: true,
        });
        await this.audit.record(tx, {
          tenantId,
          userId,
          action: 'BANK_STATEMENT_IMPORTED',
          subjectId: id,
        });
        return result(count);
      }),
    );
  }

  /** Apaga o extrato e as linhas que vieram dele. O que foi registrado a partir delas continua. */
  remove({ tenantId, companyId, userId }: CompanyTarget, id: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      const where = { tenantId, companyId, id };
      if (!(await tx.bankStatement.findFirst({ where }))) {
        throw new NotFoundException('Extrato não encontrado.');
      }
      await tx.bankStatementLine.deleteMany({ where: { tenantId, companyId, statementId: id } });
      await tx.bankStatement.deleteMany({ where });
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: 'BANK_STATEMENT_DELETED',
        subjectId: id,
      });
    });
  }

  /** Liga cada linha a um registro que já existe, todas ou nenhuma. Repetir não muda nada. */
  match(target: CompanyTarget, matches: LineMatch[]) {
    const { tenantId, userId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      const lineIds = matches.map(({ lineId }) => lineId);
      const lines = await lockLines(tx, target, lineIds);
      const { accountId } = lines.get(lineIds[0]!)!;
      if ([...lines.values()].some((line) => line.accountId !== accountId)) {
        throw new BadRequestException('Confira uma conta de cada vez.');
      }
      const missing = matches.filter(({ lineId, kind, recordId }) =>
        canAnswer(lines.get(lineId)!, kind, recordId),
      );
      if (missing.length === 0) return;
      // Duas pessoas podem confirmar o mesmo registro ao mesmo tempo, em linhas diferentes.
      await tx.$queryRaw`
          SELECT id FROM financial_account
          WHERE tenant_id = ${tenantId}::uuid AND id = ${accountId}::uuid FOR NO KEY UPDATE`;
      const recordIds = missing.map(({ recordId }) => recordId);
      const used = await tx.bankStatementLine.count({
        where: {
          ...{ tenantId, accountId },
          OR: Object.values(LINKS).map((link) => ({ [link]: { in: recordIds } })),
          id: { notIn: missing.map(({ lineId }) => lineId) },
        },
      });
      if (used > 0 || new Set(recordIds).size < recordIds.length) throw usedRecord();
      const records = await findRecords(tx, target, accountId, { id: { in: recordIds } });
      for (const { lineId, kind, recordId } of missing) {
        const record = records.find((item) => item.kind === kind && item.id === recordId);
        if (!record) throw new NotFoundException('Registro não encontrado nesta conta.');
        if (record.amount !== moneyToJson(lines.get(lineId)!.amount)) {
          throw new ConflictException('O valor do registro é diferente do valor no banco.');
        }
      }
      // Um pedido só ao banco: podem ser centenas de linhas.
      const ids = (wanted: RecordKind) =>
        missing.map(({ kind, recordId }) => (kind === wanted ? recordId : null));
      await tx.$executeRaw`
          UPDATE bank_statement_line l
          SET entry_id = m.entry_id, transfer_id = m.transfer_id,
            invoice_payment_id = m.invoice_payment_id, ignored_at = NULL
          FROM unnest(
            ${missing.map(({ lineId }) => lineId)}::uuid[], ${ids('ENTRY')}::uuid[],
            ${ids('TRANSFER')}::uuid[], ${ids('INVOICE_PAYMENT')}::uuid[]
          ) AS m(line_id, entry_id, transfer_id, invoice_payment_id)
          WHERE l.tenant_id = ${tenantId}::uuid AND l.id = m.line_id`;
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: 'BANK_LINES_RECONCILED',
        subjectId: accountId,
      });
    });
  }

  /** Registra a entrada ou a saída que só estava no banco. */
  createEntry(target: CompanyTarget, lineId: string, data: LineEntry) {
    return this.#resolve(target, lineId, 'ENTRY', data.id, async (tx, line) => {
      const { tenantId, companyId } = target;
      const { categoryId } = data;
      const isIncome = line.amount.isPositive();
      const { kind } = await this.categories.requireActive(tx, tenantId, companyId, categoryId);
      if ((kind === 'INCOME') !== isIncome) {
        throw new BadRequestException(
          isIncome
            ? 'Este valor entrou na conta: escolha uma categoria de receita.'
            : 'Este valor saiu da conta: escolha uma categoria de despesa.',
        );
      }
      const date = fromDbDate(line.date);
      await this.entries.createIn(tx, target, {
        ...data,
        accountId: line.accountId,
        amount: line.amount.abs(),
        competenceDate: date,
        paymentDate: date,
      });
    });
  }

  /** Registra o dinheiro que veio de outra conta da empresa ou foi para ela. */
  createTransfer(target: CompanyTarget, lineId: string, { id, otherAccountId }: LineTransfer) {
    return this.#resolve(target, lineId, 'TRANSFER', id, async (tx, line) => {
      if (otherAccountId === line.accountId) {
        throw new BadRequestException('Escolha uma conta diferente da do extrato.');
      }
      const [fromAccountId, toAccountId] = line.amount.isPositive()
        ? [otherAccountId, line.accountId]
        : [line.accountId, otherAccountId];
      await this.transfers.createIn(tx, target, {
        id,
        fromAccountId,
        toAccountId,
        amount: line.amount.abs(),
        transferDate: fromDbDate(line.date),
      });
    });
  }

  /** Marca como paga ou recebida uma conta em aberto, na data do banco. */
  settleTitle(target: CompanyTarget, lineId: string, { id, titleId }: LineSettlement) {
    return this.#resolve(target, lineId, 'ENTRY', id, async (tx, line) => {
      const title = await this.titles.settleIn(tx, target, titleId, {
        id,
        accountId: line.accountId,
        amount: line.amount.abs(),
        lateFee: NOTHING,
        discount: NOTHING,
        paymentDate: fromDbDate(line.date),
      });
      if ((title.kind === 'INCOME') !== line.amount.isPositive()) {
        throw new BadRequestException(
          'Um valor que entrou paga uma conta a receber, e um que saiu, uma conta a pagar.',
        );
      }
    });
  }

  /** A pessoa escolheu não registrar esta linha. */
  ignore(target: CompanyTarget, lineId: string) {
    return this.database.withTenant(target.tenantId, async (tx) => {
      const line = (await lockLines(tx, target, [lineId])).get(lineId)!;
      const status = statusOf(line);
      if (status === 'IGNORED') return;
      if (status === 'MATCHED') throw answered();
      await this.#answer(tx, target, lineId, { ignoredAt: new Date() }, 'BANK_LINE_IGNORED');
    });
  }

  /** A linha volta a ficar sem resposta. O registro continua no financeiro. */
  reopen(target: CompanyTarget, lineId: string) {
    return this.database.withTenant(target.tenantId, async (tx) => {
      const line = (await lockLines(tx, target, [lineId])).get(lineId)!;
      if (statusOf(line) === 'PENDING') return;
      await this.#answer(tx, target, lineId, {}, 'BANK_LINE_REOPENED');
    });
  }

  /** Cria um registro a partir da linha e a liga a ele, na mesma transação. Repetir não duplica. */
  #resolve(
    target: CompanyTarget,
    lineId: string,
    kind: RecordKind,
    recordId: string,
    create: (tx: TenantTransaction, line: Line) => Promise<void>,
  ) {
    return this.#refusingUsedRecord(
      this.database.withTenant(target.tenantId, async (tx) => {
        const line = (await lockLines(tx, target, [lineId])).get(lineId)!;
        if (!canAnswer(line, kind, recordId)) return;
        await create(tx, line);
        await this.#answer(tx, target, lineId, { [LINKS[kind]]: recordId });
      }),
    );
  }

  /** Troca a resposta inteira: pode ter sobrado a de um registro que foi estornado. */
  async #answer(
    tx: TenantTransaction,
    { tenantId, userId }: CompanyTarget,
    id: string,
    answer: Partial<Answer>,
    action:
      | 'BANK_LINES_RECONCILED'
      | 'BANK_LINE_IGNORED'
      | 'BANK_LINE_REOPENED' = 'BANK_LINES_RECONCILED',
  ) {
    await tx.bankStatementLine.update({
      where: { tenantId_id: { tenantId, id } },
      data: { ...NO_ANSWER, ...answer },
    });
    await this.audit.record(tx, { tenantId, userId, action, subjectId: id });
  }

  async #refusingUsedRecord(work: Promise<void>): Promise<void> {
    try {
      await work;
    } catch (error) {
      if (!isUniqueViolation(error, 'BankStatementLine')) throw error;
      throw usedRecord();
    }
  }
}

/** Linhas sem resposta, ou com a de um registro que foi estornado ou mudou de conta. */
const unanswered = (accountId: string): Prisma.BankStatementLineWhereInput => ({
  ignoredAt: null,
  NOT: {
    OR: [
      { entry: { is: { accountId, reversal: null } } },
      { transfer: { is: { reversal: null } } },
      { invoicePayment: { is: { accountId, ...ACTIVE_PAYMENT } } },
    ],
  },
});

/** A mesma regra de `unanswered`, para uma linha já lida. */
function statusOf({ accountId, ignoredAt, entry, transfer, invoicePayment }: Line): LineStatus {
  if (ignoredAt) return 'IGNORED';
  const isMatched =
    (entry && !entry.reversal && entry.accountId === accountId) ||
    (transfer && !transfer.reversal) ||
    (invoicePayment && invoicePayment.entries.length > 0 && invoicePayment.accountId === accountId);
  return isMatched ? 'MATCHED' : 'PENDING';
}

/** Se falta responder com este registro. Recusa a linha que já tem outra resposta. */
function canAnswer(line: Line, kind: RecordKind, recordId: string): boolean {
  if (statusOf(line) === 'PENDING') return true;
  if (line[LINKS[kind]] === recordId.toLowerCase()) return false;
  throw answered();
}

const usedRecord = () =>
  new ConflictException('Este registro já está ligado a outra linha do extrato.');

const answered = () =>
  new ConflictException('Esta linha do extrato já foi conferida. Atualize a página.');

const toMovement = ({ id, date, amount }: Line) => ({
  id,
  date: fromDbDate(date),
  amount: moneyToJson(amount),
});

function recordOf({ accountId, entry, transfer, invoicePayment }: Line): RecordView | null {
  if (entry) return entryToRecord(entry);
  if (transfer) return transferToRecord(transfer, accountId);
  return invoicePayment && paymentToRecord(invoicePayment);
}

const signed = (amount: Prisma.Decimal, isIn: boolean) =>
  moneyToJson(isIn ? amount : amount.negated());

const entryToRecord = (entry: NonNullable<Line['entry']>): RecordView => ({
  kind: 'ENTRY',
  id: entry.id,
  description: entry.description,
  date: fromDbDate(entry.paymentDate),
  amount: signed(entry.amount, entry.kind === 'INCOME'),
});

const transferToRecord = (
  transfer: NonNullable<Line['transfer']>,
  accountId: string,
): RecordView => ({
  kind: 'TRANSFER',
  id: transfer.id,
  description: `De ${transfer.from.name} para ${transfer.to.name}`,
  date: fromDbDate(transfer.transferDate),
  amount: signed(transfer.amount, transfer.toAccountId === accountId),
});

const paymentToRecord = (payment: NonNullable<Line['invoicePayment']>): RecordView => ({
  kind: 'INVOICE_PAYMENT',
  id: payment.id,
  description: `Fatura do cartão ${payment.card.name}`,
  date: fromDbDate(payment.paymentDate),
  amount: signed(payment.amount, false),
});

/** O que passou pela conta e não foi estornado. A fatura entra inteira, como no banco. */
async function findRecords(
  tx: TenantTransaction,
  { tenantId, companyId }: Omit<CompanyTarget, 'userId'>,
  accountId: string,
  filter: { id?: { in: string[] }; dates?: Prisma.DateTimeFilter[]; isUnlinked?: boolean },
): Promise<RecordView[]> {
  const { id, dates, isUnlinked } = filter;
  const where = {
    tenantId,
    companyId,
    ...(id && { id }),
    ...(isUnlinked && { bankLines: { none: { accountId } } }),
  };
  const entries = await tx.financialEntry.findMany({
    where: {
      ...where,
      accountId,
      invoicePaymentId: null,
      reversal: null,
      ...(dates && { OR: dates.map((paymentDate) => ({ paymentDate })) }),
    },
    include: INCLUDE.entry.include,
  });
  const transfers = await tx.financialTransfer.findMany({
    where: {
      ...where,
      reversal: null,
      AND: [
        { OR: [{ fromAccountId: accountId }, { toAccountId: accountId }] },
        ...(dates ? [{ OR: dates.map((transferDate) => ({ transferDate })) }] : []),
      ],
    },
    include: INCLUDE.transfer.include,
  });
  const payments = await tx.cardInvoicePayment.findMany({
    where: {
      ...where,
      ...ACTIVE_PAYMENT,
      accountId,
      ...(dates && { OR: dates.map((paymentDate) => ({ paymentDate })) }),
    },
    include: INCLUDE.invoicePayment.include,
  });
  return [
    ...entries.map(entryToRecord),
    ...transfers.map((transfer) => transferToRecord(transfer, accountId)),
    ...payments.map(paymentToRecord),
  ].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

/** Os que nenhuma linha do extrato desta conta usa, em qualquer um dos períodos. */
const unlinkedRecords = (
  tx: TenantTransaction,
  target: Omit<CompanyTarget, 'userId'>,
  accountId: string,
  dates: Prisma.DateTimeFilter[],
): Promise<RecordView[]> =>
  dates.length > 0
    ? findRecords(tx, target, accountId, { dates, isUnlinked: true })
    : Promise.resolve([]);

/** Período em que pode estar o registro de alguma destas linhas. */
function candidateRange(lines: { date: string }[]) {
  const dates = lines.map(({ date }) => date).sort();
  return {
    gte: toDbDate(addDays(dates[0]!, -CANDIDATE_DAYS)),
    lte: toDbDate(addDays(dates.at(-1)!, CANDIDATE_DAYS)),
  };
}

/** Numera as linhas iguais do mesmo dia: dois cafés de mesmo preço são duas saídas. */
function numberRepeated(lines: StatementLine[]) {
  const seen = new Map<string, number>();
  return lines.map((line) => {
    const key = JSON.stringify([line.date, moneyToJson(line.amount), line.description]);
    const occurrence = (seen.get(key) ?? 0) + 1;
    seen.set(key, occurrence);
    return { ...line, occurrence };
  });
}

async function requireAccount(
  tx: TenantTransaction,
  { tenantId, companyId }: Omit<CompanyTarget, 'userId'>,
  id: string,
) {
  const account = await tx.financialAccount.findFirst({ where: { tenantId, companyId, id } });
  if (!account) throw new NotFoundException('Conta não encontrada.');
  return account;
}

/** Lê as linhas depois de esperar outra resposta a elas terminar. */
async function lockLines(
  tx: TenantTransaction,
  { tenantId, companyId }: CompanyTarget,
  ids: string[],
): Promise<Map<string, Line>> {
  await tx.$queryRaw`
    SELECT id FROM bank_statement_line
    WHERE tenant_id = ${tenantId}::uuid AND id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
  const lines = await tx.bankStatementLine.findMany({
    where: { tenantId, companyId, id: { in: ids } },
    include: INCLUDE,
  });
  if (lines.length < new Set(ids).size) {
    throw new NotFoundException('Movimento do extrato não encontrado.');
  }
  return new Map(lines.map((line) => [line.id, line]));
}
