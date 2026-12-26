import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import type { ProductKind } from '../../../generated/prisma/enums.ts';
import type { ProductModel } from '../../../generated/prisma/models.ts';
import { DatabaseService } from '../../../shared/database/database.service.ts';
import { isUniqueViolation, retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { type CompanyTarget, registryUpdate } from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';

export interface NewProduct {
  kind: ProductKind;
  name: string;
  price: Prisma.Decimal | null;
}

/** Sem `id`, quem o cria é a API. */
export type ProductCreation = NewProduct & { id?: string | undefined };

export type ProductChange = { [Field in keyof NewProduct]?: NewProduct[Field] | undefined } & {
  archived?: boolean | undefined;
};

/** Produtos e serviços que a empresa vende. */
@Injectable()
export class ProductsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Inclui os arquivados. */
  list(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const products = await tx.product.findMany({
        where: { tenantId, companyId },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return products.map(toView);
    });
  }

  /**
   * Repetir o pedido com o mesmo `id` devolve o cadastro já gravado, mesmo com outros dados: ele
   * pode ter sido editado entre um envio e outro.
   */
  create(
    { tenantId, companyId, userId }: CompanyTarget,
    { id = randomUUID(), ...data }: ProductCreation,
  ) {
    return refusingRepeated(
      retryOnDuplicate('Product', () =>
        this.database.withTenant(tenantId, async (tx) => {
          await this.companies.requireCompany(tx, tenantId, companyId);
          const existing = await tx.product.findUnique({
            where: { tenantId_id: { tenantId, id } },
          });
          if (existing?.companyId === companyId) return toView(existing);
          if (existing) throw new ConflictException('Este identificador já foi usado.');
          const product = await tx.product.create({ data: { ...data, tenantId, id, companyId } });
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: 'PRODUCT_CREATED',
            subjectId: id,
          });
          return toView(product);
        }),
      ),
    );
  }

  /** Pedido repetido não muda nada. */
  change({ tenantId, companyId, userId }: CompanyTarget, id: string, change: ProductChange) {
    return refusingRepeated(
      this.database.withTenant(tenantId, async (tx) => {
        const current = await tx.product.findFirst({ where: { tenantId, companyId, id } });
        if (!current) throw new NotFoundException('Produto ou serviço não encontrado.');
        const samePrice = change.price && current.price?.equals(change.price);
        const { data, events } = registryUpdate(current, {
          ...change,
          price: samePrice ? undefined : change.price,
        });
        if (events.length === 0) return toView(current);
        const product = await tx.product.update({
          where: { tenantId_id: { tenantId, id } },
          data,
        });
        for (const event of events) {
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: `PRODUCT_${event}`,
            subjectId: id,
          });
        }
        return toView(product);
      }),
    );
  }
}

async function refusingRepeated<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (!isUniqueViolation(error, 'Product')) throw error;
    throw new ConflictException('Já existe um produto ou serviço ativo com este nome.');
  }
}

const toView = ({ id, kind, name, price, archivedAt }: ProductModel) => ({
  id,
  kind,
  name,
  price: price && moneyToJson(price),
  archived: archivedAt !== null,
});
