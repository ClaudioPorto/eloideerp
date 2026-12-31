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
import { lineage } from './category-tree.ts';

export interface NewCategory {
  name: string;
  kind: FinancialCategoryKind;
  /** Categoria que reúne esta. Sem ela, é uma categoria principal. */
  parentId?: string | null | undefined;
}

/** Sem `id`, quem o cria é a API. */
export type CategoryCreation = NewCategory & { id?: string | undefined };

/** `parentId` nulo a torna uma categoria principal. */
export type CategoryChange = RegistryChange & { parentId?: string | null | undefined };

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

  /**
   * Categoria de despesa ativa com este nome, criada dentro de `parent` se ainda não existe. Para o
   * que o próprio sistema registra.
   */
  async findOrCreateExpense(
    tx: TenantTransaction,
    target: CompanyTarget,
    name: string,
    parent?: string,
  ): Promise<string> {
    const { tenantId, companyId, userId } = target;
    await lockTree(tx, tenantId, companyId);
    // A mesma comparação do índice que impede nomes repetidos.
    const [existing] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM financial_category
      WHERE tenant_id = ${tenantId}::uuid AND company_id = ${companyId}::uuid
        AND kind = 'EXPENSE' AND archived_at IS NULL AND lower(name) = lower(${name})`;
    if (existing) return existing.id;
    const parentId = parent ? await this.findOrCreateExpense(tx, target, parent) : null;
    const id = randomUUID();
    await tx.financialCategory.create({
      data: { tenantId, id, companyId, name, kind: 'EXPENSE', parentId },
    });
    const action = 'FINANCIAL_CATEGORY_CREATED';
    await this.audit.record(tx, { tenantId, userId, action, subjectId: id });
    return id;
  }

  /** Repetir o pedido com o mesmo `id` devolve o que já foi gravado. */
  async create(
    { tenantId, companyId, userId }: CompanyTarget,
    { id = randomUUID(), name, kind, parentId = null }: CategoryCreation,
  ) {
    return this.#refusingRepeatedName(
      retryOnDuplicate('FinancialCategory', () =>
        this.database.withTenant(tenantId, async (tx) => {
          await this.companies.requireCompany(tx, tenantId, companyId);
          await lockTree(tx, tenantId, companyId);
          const existing = await tx.financialCategory.findUnique({
            where: { tenantId_id: { tenantId, id } },
          });
          if (existing?.companyId === companyId) return toView(existing);
          if (existing) throw new ConflictException('Este identificador já foi usado.');
          if (parentId !== null) {
            await requirePlace(tx, { tenantId, id, companyId, kind }, parentId, false);
          }
          const category = await tx.financialCategory.create({
            data: { tenantId, id, companyId, name, kind, parentId },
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

  /**
   * Uma categoria ativa nunca fica dentro de uma arquivada: assim, tudo o que dá para escolher
   * aparece no lugar certo.
   */
  async change({ tenantId, companyId, userId }: CompanyTarget, id: string, change: CategoryChange) {
    return this.#refusingRepeatedName(
      this.database.withTenant(tenantId, async (tx) => {
        await lockTree(tx, tenantId, companyId);
        const current = await tx.financialCategory.findFirst({
          where: { tenantId, companyId, id },
        });
        if (!current) throw new NotFoundException('Categoria não encontrada.');
        const { parentId = current.parentId } = change;
        const moved = parentId !== current.parentId;
        const { data, events } = difference(current, change);
        if (events.length === 0 && !moved) return toView(current);
        const archived = change.archived ?? current.archivedAt !== null;
        const restored = !archived && current.archivedAt !== null;
        if (parentId !== null && (moved || restored)) {
          await requirePlace(tx, current, parentId, archived);
        }
        if (archived && !current.archivedAt) await refuseActiveChildren(tx, current);
        const category = await tx.financialCategory.update({
          where: { tenantId_id: { tenantId, id } },
          data: { ...data, parentId },
        });
        for (const event of [...events, ...(moved ? (['MOVED'] as const) : [])]) {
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

/** Uma mudança por vez em cada empresa: duas juntas poderiam pôr uma categoria dentro dela mesma. */
const lockTree = (tx: TenantTransaction, tenantId: string, companyId: string) =>
  tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${`categories:${tenantId}:${companyId.toLowerCase()}`}, 0))`;

type Placed = Pick<FinancialCategoryModel, 'tenantId' | 'companyId' | 'id' | 'kind'>;

/** Confere se a categoria pode ficar dentro de `parentId`. */
async function requirePlace(
  tx: TenantTransaction,
  { tenantId, companyId, id, kind }: Placed,
  parentId: string,
  archived: boolean,
) {
  const categories = await tx.financialCategory.findMany({ where: { tenantId, companyId } });
  const [parent, ...above] = lineage(new Map(categories.map((item) => [item.id, item])), parentId);
  if (!parent) throw new NotFoundException('Categoria pai não encontrada.');
  if (parent.kind !== kind) {
    throw new ConflictException('A categoria pai precisa ser do mesmo tipo: receita ou despesa.');
  }
  if ([parent, ...above].some((item) => item.id === id)) {
    throw new ConflictException('Uma categoria não pode ficar dentro dela mesma.');
  }
  if (parent.archivedAt && !archived) {
    throw new ConflictException(
      `A categoria pai, ${parent.name}, está arquivada. Reative-a ou escolha outra.`,
    );
  }
}

async function refuseActiveChildren(tx: TenantTransaction, { tenantId, companyId, id }: Placed) {
  const children = await tx.financialCategory.count({
    where: { tenantId, companyId, parentId: id, archivedAt: null },
  });
  if (children === 0) return;
  throw new ConflictException(
    'Esta categoria tem subcategorias ativas. Arquive-as ou mude a categoria pai delas antes.',
  );
}

function toView(category: FinancialCategoryModel) {
  return {
    id: category.id,
    parentId: category.parentId,
    name: category.name,
    kind: category.kind,
    archived: category.archivedAt !== null,
  };
}
