import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import type { TenantTransaction } from '../../../shared/database/database.service.ts';
import { CategoriesService } from '../categories/categories.service.ts';
import { EntriesService } from '../entries/entries.service.ts';
import type { CompanyTarget } from '../registry.ts';
import { fitsInstallments, TOO_MANY_INSTALLMENTS } from '../titles/installments.ts';
import { TitlesService } from '../titles/titles.service.ts';

/** `id` é o do lançamento ou do primeiro título que a venda cria. */
export interface NewSale {
  id: string;
  categoryId: string;
  /** Dia da venda. Já recebida, é também o dia em que o dinheiro entrou. */
  saleDate: string;
  payment:
    | { when: 'NOW'; accountId: string }
    /** `dueDate` é o primeiro vencimento. */
    | { when: 'LATER'; dueDate: string; installments: number };
}

/** `id` é o do lançamento ou do primeiro título que a compra cria. */
export interface NewPurchase {
  id: string;
  categoryId: string;
  amount: Prisma.Decimal;
  /** Dia da compra. Já paga, é também o dia em que o dinheiro saiu. */
  purchaseDate: string;
  payment:
    | { when: 'NOW'; accountId: string }
    /** `dueDate` é o primeiro vencimento. No cartão, o da fatura. */
    | { when: 'LATER'; dueDate: string; installments: number; cardId: string | null }
    /** Como na nota: cada parcela com o seu valor, em ordem de vencimento. A soma é o total. */
    | { when: 'SCHEDULE'; installments: { dueDate: string; amount: Prisma.Decimal }[] };
}

interface Movement {
  id: string;
  categoryId: string;
  competenceDate: string;
  contactId: string | null;
  amount: Prisma.Decimal;
  description: string;
}

export interface SaleOrigin {
  /** Nulo se não há um cliente só, como em um turno de corridas. */
  contactId: string | null;
  amount: Prisma.Decimal;
  description: string;
}

/** Vendas e compras que vêm de outro módulo. No Financeiro, são lançamentos e títulos como os outros. */
@Injectable()
export class SalesService {
  constructor(
    @Inject(CategoriesService) private readonly categories: CategoriesService,
    @Inject(EntriesService) private readonly entries: EntriesService,
    @Inject(TitlesService) private readonly titles: TitlesService,
  ) {}

  async record(
    tx: TenantTransaction,
    target: CompanyTarget,
    { id, categoryId, saleDate, payment }: NewSale,
    origin: SaleOrigin,
  ) {
    await this.#requireKind(tx, target, categoryId, 'INCOME');
    return this.#record(
      tx,
      target,
      { ...origin, id, categoryId, competenceDate: saleDate },
      payment.when === 'NOW' ? payment : { ...payment, cardId: null },
    );
  }

  async recordPurchase(
    tx: TenantTransaction,
    target: CompanyTarget,
    { id, categoryId, amount, purchaseDate, payment }: NewPurchase,
    origin: { contactId: string | null; description: string },
  ) {
    await this.#requireKind(tx, target, categoryId, 'EXPENSE');
    const purchase = { ...origin, id, categoryId, amount, competenceDate: purchaseDate };
    return this.#record(tx, target, purchase, payment);
  }

  /** Recusa um `id` que já gravou algo, mesmo estornado: a nova receita se perderia nele. */
  async requireNew(tx: TenantTransaction, tenantId: string, id: string) {
    const where = { tenantId_id: { tenantId, id } };
    const existing =
      (await tx.financialEntry.findUnique({ where })) ??
      (await tx.financialTitle.findUnique({ where }));
    if (existing) {
      throw new ConflictException('Isto já foi gravado. Atualize a página para conferir.');
    }
  }

  /** Estorna ou cancela o que `record` ou `recordPurchase` gravou. Com parcela paga, recusa. */
  async undo(
    tx: TenantTransaction,
    target: CompanyTarget,
    { entryId, titleId }: { entryId: string | null; titleId: string | null },
    reason: string,
  ) {
    if (entryId) await this.entries.reverseIn(tx, target, entryId, reason);
    if (titleId) await this.titles.cancelPurchaseIn(tx, target, titleId, reason);
  }

  async #requireKind(
    tx: TenantTransaction,
    { tenantId, companyId }: CompanyTarget,
    categoryId: string,
    expected: 'INCOME' | 'EXPENSE',
  ) {
    const { kind } = await this.categories.requireActive(tx, tenantId, companyId, categoryId);
    if (kind === expected) return;
    throw new BadRequestException(
      `Escolha uma categoria de ${expected === 'INCOME' ? 'receita' : 'despesa'}.`,
    );
  }

  async #record(
    tx: TenantTransaction,
    target: CompanyTarget,
    movement: Movement,
    payment: NewPurchase['payment'],
  ): Promise<{ entryId: string } | { titleId: string }> {
    const { id, competenceDate, amount } = movement;
    if (payment.when === 'NOW') {
      const { accountId } = payment;
      await this.entries.createIn(tx, target, {
        ...movement,
        accountId,
        paymentDate: competenceDate,
      });
      return { entryId: id };
    }
    if (payment.when === 'SCHEDULE') {
      const [first, ...others] = payment.installments;
      const title = { ...movement, dueDate: first!.dueDate, cardId: null };
      if (others.length > 0) {
        await this.titles.createScheduleIn(tx, target, title, payment.installments);
      } else {
        await this.titles.createIn(tx, target, title);
      }
      return { titleId: id };
    }
    const { dueDate, installments, cardId } = payment;
    if (!fitsInstallments(amount, installments)) {
      throw new BadRequestException(TOO_MANY_INSTALLMENTS);
    }
    const title = { ...movement, dueDate, cardId };
    if (installments > 1) {
      await this.titles.createInstallmentsIn(tx, target, { ...title, installments });
    } else {
      await this.titles.createIn(tx, target, title);
    }
    return { titleId: id };
  }
}
