import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { monthInstants } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import type { CompanyTarget } from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { lockProduct, lockStock, readProduct, stockOf } from './products.service.ts';
import { consume, type Demand, recipeNeeds } from './stock-plan.ts';
import { isWhole } from './units.ts';

export interface NewStockMovement {
  id: string;
  kind: 'ENTRY' | 'LOSS' | 'COUNT';
  /** Quanto entrou, saiu ou foi contado, sempre a partir de zero. */
  quantity: Prisma.Decimal;
  note: string | null;
}

export interface NewProduction {
  id: string;
  /** Quanto foi feito, na unidade do produto. */
  quantity: Prisma.Decimal;
}

/** Quantos a lista mostra, dos mais novos para os mais antigos. */
const LIST_LIMIT = 100;

/** Quantos o resumo do estoque mostra. */
const LATEST_LIMIT = 10;

const ORIGIN = {
  production: { include: { product: { select: { name: true } } } },
  quote: { select: { id: true, number: true } },
  purchaseOrder: { select: { id: true, number: true } },
  purchaseInvoice: { select: { id: true, number: true } },
  vehicleLog: { select: { vehicle: { select: { id: true, name: true } } } },
} satisfies Prisma.StockMovementInclude;

type MovementWithOrigin = Prisma.StockMovementGetPayload<{ include: typeof ORIGIN }>;

/** Entradas, perdas, contagens, produção e baixa pela venda. */
@Injectable()
export class StockService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
  ) {}

  list(tenantId: string, companyId: string, productId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await readProduct(tx, tenantId, companyId, productId);
      const movements = await tx.stockMovement.findMany({
        where: { tenantId, companyId, productId },
        include: ORIGIN,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: LIST_LIMIT,
      });
      return movements.map(toView);
    });
  }

  /** De todos os produtos: quantos houve no mês (AAAA-MM) e os mais novos dele. */
  month(tenantId: string, companyId: string, month: string) {
    const where = { tenantId, companyId, createdAt: monthInstants(month) };
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const count = await tx.stockMovement.count({ where });
      const latest = await tx.stockMovement.findMany({
        where,
        include: { ...ORIGIN, product: { select: { id: true, name: true, unit: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: LATEST_LIMIT,
      });
      return {
        count,
        latest: latest.map(({ product, ...movement }) => ({ ...toView(movement), product })),
      };
    });
  }

  /** Repetir o pedido com o mesmo `id` não conta duas vezes. Devolve o produto, com o saldo. */
  move(
    { tenantId, companyId, userId }: CompanyTarget,
    productId: string,
    { id, kind, quantity, note }: NewStockMovement,
  ) {
    return retryOnDuplicate('StockMovement', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await lockStock(tx, tenantId, companyId);
        const product = await lockProduct(tx, tenantId, companyId, productId);
        const existing = await tx.stockMovement.findUnique({
          where: { tenantId_id: { tenantId, id } },
        });
        if (existing) {
          const same =
            existing.productId === product.id &&
            existing.kind === kind &&
            existing.purchaseOrderId === null &&
            existing.purchaseInvoiceId === null &&
            existing.vehicleLogId === null &&
            (existing.counted ?? existing.quantity.abs()).equals(quantity) &&
            existing.note === note;
          if (same) return readProduct(tx, tenantId, companyId, productId);
          throw alreadyRecorded('Este movimento');
        }
        if (product.kind === 'SERVICE') {
          throw new ConflictException('Um serviço não tem estoque.');
        }
        requireTracked(product);
        const change = {
          ENTRY: () => quantity,
          LOSS: () => quantity.negated(),
          COUNT: async () => {
            const stock = await stockOf(tx, tenantId, [product.id]);
            return quantity.minus(stock.get(product.id) ?? 0);
          },
        };
        await tx.stockMovement.create({
          data: {
            tenantId,
            id,
            companyId,
            productId,
            kind,
            quantity: await change[kind](),
            counted: kind === 'COUNT' ? quantity : null,
            note,
            createdBy: userId,
          },
        });
        await this.audit.record(tx, { tenantId, userId, action: 'STOCK_MOVED', subjectId: id });
        return readProduct(tx, tenantId, companyId, productId);
      }),
    );
  }

  /**
   * Gasta o que a receita pede e soma o produto pronto. Se faltar algo, grava assim mesmo: quem
   * avisa antes é a tela, e o saldo negativo mostra o que falta comprar.
   */
  produce(target: CompanyTarget, productId: string, { id, quantity }: NewProduction) {
    const { tenantId, companyId, userId } = target;
    return retryOnDuplicate('Production', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await lockStock(tx, tenantId, companyId);
        const product = await lockProduct(tx, tenantId, companyId, productId);
        const existing = await tx.production.findUnique({
          where: { tenantId_id: { tenantId, id } },
        });
        if (existing) {
          if (existing.productId === product.id && existing.quantity.equals(quantity)) {
            return readProduct(tx, tenantId, companyId, productId);
          }
          throw alreadyRecorded('Esta produção');
        }
        if (product.kind === 'SERVICE') {
          throw new ConflictException('Um serviço não tem estoque para produzir.');
        }
        requireTracked(product);
        if (!product.recipeYield) {
          throw new ConflictException('Informe a ficha técnica deste produto antes de produzir.');
        }
        await tx.production.create({
          data: { tenantId, id, companyId, productId, quantity, createdBy: userId },
        });
        const origin = { kind: 'PRODUCTION', productionId: id } as const;
        await this.#consume(
          tx,
          target,
          recipeNeeds(product.recipe, product.recipeYield, quantity),
          origin,
        );
        await tx.stockMovement.create({
          data: {
            ...origin,
            tenantId,
            id: randomUUID(),
            companyId,
            productId,
            quantity,
            createdBy: userId,
          },
        });
        await this.audit.record(tx, {
          tenantId,
          userId,
          action: 'PRODUCTION_RECORDED',
          subjectId: id,
        });
        return readProduct(tx, tenantId, companyId, productId);
      }),
    );
  }

  /** Grava os movimentos da produção ao contrário. Repetir não muda nada. */
  undoProduction(
    { tenantId, companyId, userId }: CompanyTarget,
    productId: string,
    productionId: string,
  ) {
    return this.database.withTenant(tenantId, async (tx) => {
      await lockStock(tx, tenantId, companyId);
      const production = await tx.production.findFirst({
        where: { tenantId, companyId, productId, id: productionId },
        include: { movements: true },
      });
      if (!production) throw new NotFoundException('Produção não encontrada.');
      if (production.reversedAt) return readProduct(tx, tenantId, companyId, productId);
      await tx.stockMovement.createMany({
        data: production.movements.map((movement) => ({
          kind: movement.kind,
          productionId,
          tenantId,
          id: randomUUID(),
          companyId,
          productId: movement.productId,
          quantity: movement.quantity.negated(),
          createdBy: userId,
        })),
      });
      await tx.production.update({
        where: { tenantId_id: { tenantId, id: productionId } },
        data: { reversedAt: new Date() },
      });
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: 'PRODUCTION_REVERSED',
        subjectId: productionId,
      });
      return readProduct(tx, tenantId, companyId, productId);
    });
  }

  /** Baixa o que foi vendido, na transação da venda. */
  async sell(tx: TenantTransaction, target: CompanyTarget, quoteId: string, demands: Demand[]) {
    if (demands.length === 0) return;
    await lockStock(tx, target.tenantId, target.companyId);
    await this.#consume(tx, target, demands, { kind: 'SALE', quoteId });
  }

  /** Soma o que chegou de um pedido de compra ou de uma nota, menos o que não é controlado, na transação do recebimento. */
  async receive(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    origin: { purchaseOrderId: string } | { purchaseInvoiceId: string },
    items: Demand[],
  ) {
    await lockStock(tx, tenantId, companyId);
    const untracked = await tx.product.findMany({
      where: { tenantId, tracksStock: false, id: { in: items.map((item) => item.productId) } },
      select: { id: true },
    });
    const skipped = new Set(untracked.map(({ id }) => id));
    await tx.stockMovement.createMany({
      data: items
        .filter(({ productId, quantity }) => quantity.gt(0) && !skipped.has(productId))
        .map((item) => ({
          ...item,
          ...origin,
          kind: 'ENTRY',
          tenantId,
          id: randomUUID(),
          companyId,
          createdBy: userId,
        })),
    });
  }

  /** Tira o que a nota pôs, na transação que a desfaz. */
  async returnInvoice(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    purchaseInvoiceId: string,
  ) {
    await lockStock(tx, tenantId, companyId);
    const movements = await tx.stockMovement.findMany({ where: { tenantId, purchaseInvoiceId } });
    await tx.stockMovement.createMany({
      data: movements.map(({ productId, quantity }) => ({
        ...{ tenantId, id: randomUUID(), companyId, productId, purchaseInvoiceId },
        kind: 'LOSS',
        quantity: quantity.negated(),
        createdBy: userId,
      })),
    });
  }

  /**
   * Tira do estoque o que foi posto em um veículo, na transação da troca. Em um serviço, sai o que
   * a ficha técnica pede.
   */
  async install(tx: TenantTransaction, target: CompanyTarget, vehicleLogId: string, used: Demand) {
    await lockStock(tx, target.tenantId, target.companyId);
    await this.#consume(tx, target, [used], { kind: 'LOSS', vehicleLogId });
  }

  /** Devolve o que a troca tirou. */
  async uninstall(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    vehicleLogId: string,
  ) {
    const movements = await tx.stockMovement.findMany({ where: { tenantId, vehicleLogId } });
    await tx.stockMovement.createMany({
      data: movements.map(({ productId, quantity }) => ({
        tenantId,
        id: randomUUID(),
        companyId,
        productId,
        vehicleLogId,
        kind: 'ENTRY',
        quantity: quantity.negated(),
        createdBy: userId,
      })),
    });
  }

  async #consume(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    demands: Demand[],
    origin:
      | { kind: 'PRODUCTION'; productionId: string }
      | { kind: 'SALE'; quoteId: string }
      | { kind: 'LOSS'; vehicleLogId: string },
  ) {
    const products = await tx.product.findMany({
      where: { tenantId, companyId },
      select: {
        id: true,
        kind: true,
        unit: true,
        recipeYield: true,
        recipe: { select: { componentId: true, quantity: true }, orderBy: { position: 'asc' } },
      },
    });
    const stock = await stockOf(
      tx,
      tenantId,
      products.map(({ id }) => id),
    );
    const used = consume(
      new Map(
        products.map((product) => [
          product.id,
          {
            ...product,
            whole: isWhole(product.unit) && product.kind !== 'SERVICE',
            stock: stock.get(product.id) ?? null,
          },
        ]),
      ),
      demands,
    );
    await tx.stockMovement.createMany({
      data: [...used].map(([productId, quantity]) => ({
        ...origin,
        tenantId,
        id: randomUUID(),
        companyId,
        productId,
        quantity: quantity.negated(),
        createdBy: userId,
      })),
    });
  }
}

function requireTracked({ name, tracksStock }: { name: string; tracksStock: boolean }) {
  if (tracksStock) return;
  throw new ConflictException(
    `Você escolheu não controlar o estoque de “${name}”. Para voltar, edite o cadastro.`,
  );
}

const alreadyRecorded = (what: string) =>
  new ConflictException(
    `${what} já foi gravad${what.startsWith('Esta') ? 'a' : 'o'} com outros dados. Atualize a página para conferir.`,
  );

const toView = (movement: MovementWithOrigin) => ({
  id: movement.id,
  kind: movement.kind,
  quantity: movement.quantity.toFixed(),
  counted: movement.counted && movement.counted.toFixed(),
  note: movement.note,
  production: movement.production && {
    id: movement.production.id,
    productId: movement.production.productId,
    productName: movement.production.product.name,
    quantity: movement.production.quantity.toFixed(),
    reversed: movement.production.reversedAt !== null,
  },
  quote: movement.quote,
  purchaseOrder: movement.purchaseOrder,
  purchaseInvoice: movement.purchaseInvoice,
  vehicle: movement.vehicleLog?.vehicle ?? null,
  createdAt: movement.createdAt.toISOString(),
});
