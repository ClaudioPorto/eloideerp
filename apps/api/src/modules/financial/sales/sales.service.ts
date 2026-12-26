import { BadRequestException, Inject, Injectable } from '@nestjs/common';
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

export interface SaleOrigin {
  contactId: string;
  amount: Prisma.Decimal;
  description: string;
}

/** Vendas que vêm de outro módulo. No Financeiro, são lançamentos e títulos como os outros. */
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
  ): Promise<{ entryId: string } | { titleId: string }> {
    const { tenantId, companyId } = target;
    const { kind } = await this.categories.requireActive(tx, tenantId, companyId, categoryId);
    if (kind !== 'INCOME') throw new BadRequestException('Escolha uma categoria de receita.');
    const sale = { ...origin, id, categoryId, competenceDate: saleDate };
    if (payment.when === 'NOW') {
      const { accountId } = payment;
      await this.entries.createIn(tx, target, { ...sale, accountId, paymentDate: saleDate });
      return { entryId: id };
    }
    const { dueDate, installments } = payment;
    if (!fitsInstallments(origin.amount, installments)) {
      throw new BadRequestException(TOO_MANY_INSTALLMENTS);
    }
    const title = { ...sale, dueDate, cardId: null };
    if (installments > 1) {
      await this.titles.createInstallmentsIn(tx, target, { ...title, installments });
    } else {
      await this.titles.createIn(tx, target, title);
    }
    return { titleId: id };
  }
}
