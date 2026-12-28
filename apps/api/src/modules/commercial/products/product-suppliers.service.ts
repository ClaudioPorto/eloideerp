import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { roundMoney } from '../../../shared/money/money.ts';
import { type CompanyTarget, ContactsService, registryUpdate } from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { lockProduct, readProduct } from './products.service.ts';
import { isWhole } from './units.ts';

export interface SupplierTerms {
  /** Como vem e quanto entra no estoque com cada uma. `null` se é vendido na unidade do estoque. */
  package: { name: string; quantity: Prisma.Decimal } | null;
  /** De cada embalagem ou, sem ela, de cada unidade do estoque. */
  price: Prisma.Decimal | null;
  /** O mínimo que ele vende, em embalagens ou, sem elas, na unidade do estoque. */
  minQuantity: Prisma.Decimal | null;
  deliveryDays: number | null;
  /** Nota do produto dele, de 1 a 5. Sem ela, fica a que já estava: o app antigo não a envia. */
  quality?: number | null | undefined;
}

/** O que uma nota diz da compra de um produto. */
export interface Purchase {
  productId: string;
  packageName: string;
  /** Quanto entra no estoque a cada unidade da nota. */
  unitsEach: Prisma.Decimal;
  /** Na unidade da nota. */
  quantity: Prisma.Decimal;
  total: Prisma.Decimal;
}

/** Quem vende cada produto, e como. */
@Injectable()
export class ProductSuppliersService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Repetir o pedido não muda nada. */
  save(target: CompanyTarget, productId: string, contactId: string, terms: SupplierTerms) {
    const { tenantId, companyId } = target;
    const { package: pack, quality, ...others } = terms;
    const data = {
      ...others,
      ...(quality !== undefined && { quality }),
      packageName: pack?.name ?? null,
      packageQuantity: pack?.quantity ?? null,
    };
    return this.database.withTenant(tenantId, async (tx) => {
      const product = await lockProduct(tx, tenantId, companyId, productId);
      if (product.kind === 'SERVICE') {
        throw new ConflictException('Um serviço não tem fornecedor de estoque.');
      }
      if (isWhole(product.unit) && pack && !pack.quantity.isInteger()) {
        throw new BadRequestException(
          'Informe quantas unidades vêm na embalagem, em número inteiro. Outro tamanho é outro produto.',
        );
      }
      const current = product.suppliers.find((supplier) => supplier.contactId === contactId);
      const unchanged =
        current && registryUpdate({ ...current, archivedAt: null }, data).events.length === 0;
      if (unchanged && product.supplierId) return readProduct(tx, tenantId, companyId, productId);
      if (!current)
        await this.contacts.requireActive(tx, tenantId, companyId, contactId, 'supplier');
      const key = { tenantId, productId, contactId };
      await tx.productSupplier.upsert({
        where: { tenantId_productId_contactId: key },
        create: { ...key, companyId, ...data },
        update: data,
      });
      return this.#finish(tx, target, productId, product.supplierId ?? contactId);
    });
  }

  /**
   * Guarda o preço pago em uma nota. Quem comprou em embalagem passa a ter essa embalagem; quem
   * comprou solto mantém a que já estava, com o preço dela refeito. O mínimo, o prazo e a nota não mudam.
   */
  async recordPrices(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    contactId: string,
    purchases: Purchase[],
  ) {
    const current = new Map(
      (
        await tx.productSupplier.findMany({
          where: {
            tenantId,
            contactId,
            productId: { in: purchases.map((item) => item.productId) },
          },
        })
      ).map((supplier) => [supplier.productId, supplier]),
    );
    for (const { productId, packageName, unitsEach, quantity, total } of purchases) {
      const known = current.get(productId);
      const size = unitsEach.equals(1) ? (known?.packageQuantity ?? null) : unitsEach;
      const price = roundMoney(total.times(size ?? 1).div(quantity.times(unitsEach)));
      const data = {
        packageQuantity: size,
        packageName: unitsEach.equals(1) ? (known?.packageName ?? null) : packageName,
        // Brinde ou menos de meio centavo: não há preço para guardar.
        ...(price.gt(0) && { price }),
      };
      const key = { tenantId, productId, contactId };
      await tx.productSupplier.upsert({
        where: { tenantId_productId_contactId: key },
        create: { ...key, companyId, ...data },
        update: data,
      });
      await tx.product.updateMany({
        where: { tenantId, id: productId, supplierId: null },
        data: { supplierId: contactId },
      });
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: 'PRODUCT_SUPPLIERS_CHANGED',
        subjectId: productId,
      });
    }
  }

  /** Repetir não muda nada. */
  remove(target: CompanyTarget, productId: string, contactId: string) {
    const { tenantId, companyId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      const { suppliers, supplierId } = await lockProduct(tx, tenantId, companyId, productId);
      const others = suppliers.filter((supplier) => supplier.contactId !== contactId);
      if (others.length === suppliers.length) {
        return readProduct(tx, tenantId, companyId, productId);
      }
      await tx.productSupplier.delete({
        where: { tenantId_productId_contactId: { tenantId, productId, contactId } },
      });
      const main = supplierId === contactId ? (others[0]?.contactId ?? null) : supplierId;
      return this.#finish(tx, target, productId, main);
    });
  }

  async #finish(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    id: string,
    supplierId: string | null,
  ) {
    await tx.product.update({ where: { tenantId_id: { tenantId, id } }, data: { supplierId } });
    await this.audit.record(tx, {
      tenantId,
      userId,
      action: 'PRODUCT_SUPPLIERS_CHANGED',
      subjectId: id,
    });
    return readProduct(tx, tenantId, companyId, id);
  }
}
