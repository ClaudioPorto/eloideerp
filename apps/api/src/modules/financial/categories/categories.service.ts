import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { FinancialCategoryKind } from '../../../generated/prisma/enums.ts';
import type { FinancialCategoryModel } from '../../../generated/prisma/models.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { isUniqueViolation, retryOnDuplicate } from '../../../shared/database/errors.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { AuditService } from '../../platform/index.ts';
import { type CompanyTarget, difference, type RegistryChange } from '../registry.ts';

export interface NewCategory {
  name: string;
  kind: FinancialCategoryKind;
}

/** Sem `id`, quem o cria é a API. */
export type CategoryCreation = NewCategory & { id?: string | undefined };

@Injectable()
export class CategoriesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Inclui as arquivadas. */
  list(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const categories = await tx.financialCategory.findMany({
        where: { tenantId, companyId },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return categories.map(toView);
    });
  }

  /** Categorias de receita, com as arquivadas. */
  async income(tx: TenantTransaction, tenantId: string, companyId: string) {
    const categories = await tx.financialCategory.findMany({
      where: { tenantId, companyId, kind: 'INCOME' },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return categories.map(toView);
  }

  /** Categoria que pode receber registros novos. */
  async requireActive(tx: TenantTransaction, tenantId: string, companyId: string, id: string) {
    const category = await tx.financialCategory.findFirst({ where: { tenantId, companyId, id } });
    if (!category) throw new NotFoundException('Categoria não encontrada.');
    if (category.archivedAt) {
      throw new ConflictException('A categoria está arquivada. Reative-a ou escolha outra.');
    }
    return category;
  }

  /** Repetir o pedido com o mesmo `id` devolve o que já foi gravado. */
  async create(
    { tenantId, companyId, userId }: CompanyTarget,
    { id = randomUUID(), ...data }: CategoryCreation,
  ) {
    return this.#refusingRepeatedName(
      retryOnDuplicate('FinancialCategory', () =>
        this.database.withTenant(tenantId, async (tx) => {
          await this.companies.requireCompany(tx, tenantId, companyId);
          const existing = await tx.financialCategory.findUnique({
            where: { tenantId_id: { tenantId, id } },
          });
          if (existing?.companyId === companyId) return toView(existing);
          if (existing) throw new ConflictException('Este identificador já foi usado.');
          const category = await tx.financialCategory.create({
            data: {
              ...data,
              tenantId,
              id,
              companyId,
            },
          });
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: 'FINANCIAL_CATEGORY_CREATED',
            subjectId: category.id,
          });
          return toView(category);
        }),
      ),
    );
  }

  async change({ tenantId, companyId, userId }: CompanyTarget, id: string, change: RegistryChange) {
    return this.#refusingRepeatedName(
      this.database.withTenant(tenantId, async (tx) => {
        const current = await tx.financialCategory.findFirst({
          where: { tenantId, companyId, id },
        });
        if (!current) throw new NotFoundException('Categoria não encontrada.');
        const { data, events } = difference(current, change);
        if (events.length === 0) return toView(current);
        const category = await tx.financialCategory.update({
          where: { tenantId_id: { tenantId, id } },
          data,
        });
        for (const event of events) {
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: `FINANCIAL_CATEGORY_${event}`,
            subjectId: id,
          });
        }
        return toView(category);
      }),
    );
  }

  async #refusingRepeatedName<T>(work: Promise<T>): Promise<T> {
    try {
      return await work;
    } catch (error) {
      if (!isUniqueViolation(error, 'FinancialCategory')) throw error;
      throw new ConflictException('Já existe uma categoria ativa deste tipo com este nome.');
    }
  }
}

function toView(category: FinancialCategoryModel) {
  return {
    id: category.id,
    name: category.name,
    kind: category.kind,
    archived: category.archivedAt !== null,
  };
}
