import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Plan, Prisma } from '../../../generated/prisma/client.ts';
import type { BillingInterval, Capability } from '../../../generated/prisma/enums.ts';
import { type CatalogClient, DatabaseService } from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { PaymentGateway } from '../payments/payment-gateway.ts';

export interface NewPlan {
  id: string;
  name: string;
  capabilities: Capability[];
  price: Prisma.Decimal;
  interval: BillingInterval;
}

export interface PlanChange {
  name?: string | undefined;
  price?: Prisma.Decimal | undefined;
  archived?: boolean | undefined;
}

/** Os planos à venda. São iguais para todos os clientes e só quem administra os muda. */
@Injectable()
export class PlansService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PaymentGateway) private readonly payments: PaymentGateway,
  ) {}

  /** Todos, com os que não são mais oferecidos. */
  list(adminId: string): Promise<Plan[]> {
    return this.database.withPlatformAdmin(adminId, (tx) =>
      tx.plan.findMany({ orderBy: [{ price: 'asc' }, { createdAt: 'asc' }] }),
    );
  }

  /** Os que alguém pode assinar hoje. Vazio enquanto a cobrança não está ligada. */
  async onSale(client: Pick<CatalogClient, 'plan'> = this.database.catalog): Promise<Plan[]> {
    if (!this.payments.isEnabled) return [];
    return client.plan.findMany({
      where: { archivedAt: null },
      orderBy: [{ price: 'asc' }, { createdAt: 'asc' }],
    });
  }

  /** O que o site mostra a quem ainda não tem conta. */
  async offers(): Promise<{ plans: Plan[]; trialDays: number | null }> {
    const [plans, { days }] = await Promise.all([
      this.onSale(),
      this.database.catalog.trialOffer.findUniqueOrThrow({ where: { id: 1 } }),
    ]);
    return { plans, trialDays: days };
  }

  /** Dias de teste de quem cadastra uma empresa. Nulo não tem prazo. */
  trialDays(adminId: string): Promise<number | null> {
    return this.database.withPlatformAdmin(adminId, async (tx) => {
      const offer = await tx.trialOffer.findUniqueOrThrow({ where: { id: 1 } });
      return offer.days;
    });
  }

  /** Vale para os próximos cadastros. */
  async changeTrialDays(adminId: string, days: number | null): Promise<void> {
    await this.database.withPlatformAdmin(adminId, (tx) =>
      tx.trialOffer.update({ where: { id: 1 }, data: { days } }),
    );
  }

  /** Cria no Stripe e guarda aqui. Repetir com o mesmo identificador não cria outro. */
  async create(adminId: string, { id, ...plan }: NewPlan): Promise<Plan> {
    const { productId, priceId } = await this.payments.createPlan({ id, ...plan });
    return retryOnDuplicate('Plan', () =>
      this.database.withPlatformAdmin(adminId, async (tx) => {
        const existing = await tx.plan.findUnique({ where: { id } });
        if (existing) return existing;
        return tx.plan.create({
          data: {
            ...plan,
            id,
            capabilities: [...new Set<Capability>(['COMPANY', ...plan.capabilities])],
            stripeProductId: productId,
            stripePriceId: priceId,
          },
        });
      }),
    );
  }

  /** O preço novo vale para as próximas assinaturas. Quem já assina continua no anterior. */
  async change(adminId: string, id: string, change: PlanChange): Promise<Plan> {
    const plan = await this.database.withPlatformAdmin(adminId, (tx) =>
      tx.plan.findUnique({ where: { id } }),
    );
    if (!plan) throw new NotFoundException('Plano não encontrado.');
    const { name, price, archived } = change;
    const { stripeProductId: productId } = plan;
    const isRenamed = name !== undefined && name !== plan.name;
    const isMoved = archived !== undefined && archived !== (plan.archivedAt !== null);
    if (isRenamed || isMoved) {
      await this.payments.updateProduct(productId, {
        ...(isRenamed && { name }),
        ...(isMoved && { active: !archived }),
      });
    }
    const priceId =
      price && !price.eq(plan.price)
        ? await this.payments.changePrice({
            productId,
            priceId: plan.stripePriceId,
            price,
            interval: plan.interval,
          })
        : plan.stripePriceId;
    return this.database.withPlatformAdmin(adminId, (tx) =>
      tx.plan.update({
        where: { id },
        data: {
          ...(isRenamed && { name }),
          ...(isMoved && { archivedAt: archived ? new Date() : null }),
          ...(price && { price, stripePriceId: priceId }),
        },
      }),
    );
  }
}
