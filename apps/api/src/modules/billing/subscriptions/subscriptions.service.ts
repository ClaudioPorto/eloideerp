import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import type { Plan } from '../../../generated/prisma/client.ts';
import { APP_CONFIG, type AppConfig } from '../../../shared/config/config.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import type { Identity } from '../../identity/index.ts';
import { currentLicenses, endLicense, grantLicense, lockLicense } from '../licenses/license.ts';
import { PaymentGateway, type SubscriptionSnapshot } from '../payments/payment-gateway.ts';
import {
  GRANTS,
  mainSubscription,
  NOT_STARTED,
  OPEN,
  type SubscriptionWithPlan,
} from './subscription.ts';

const uuid = z.uuid();

/** Tela do site em que o cliente escolhe o plano e acompanha a assinatura. */
const PAGE = '/assinatura';

@Injectable()
export class SubscriptionsService {
  readonly #logger = new Logger('Assinaturas');

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PaymentGateway) private readonly payments: PaymentGateway,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
  ) {}

  /** A assinatura do cliente, se já teve uma, e os planos à venda. */
  async current(
    tenantId: string,
  ): Promise<{ subscription: SubscriptionWithPlan | null; plans: Plan[] }> {
    return this.database.withTenant(tenantId, async (tx) => ({
      subscription: mainSubscription(
        await tx.subscription.findMany({ where: { tenantId }, include: { plan: true } }),
      ),
      plans: this.payments.isEnabled
        ? await tx.plan.findMany({
            where: { archivedAt: null },
            orderBy: [{ price: 'asc' }, { createdAt: 'asc' }],
          })
        : [],
    }));
  }

  /** Endereço em que o cliente paga. A licença só muda quando o Stripe avisa que ele pagou. */
  async checkout(tenantId: string, identity: Identity, planId: string): Promise<string> {
    const { plan, account, name, trialEnd } = await this.database.withTenant(
      tenantId,
      async (tx) => {
        const open = await tx.subscription.count({ where: { tenantId, status: { in: OPEN } } });
        if (open)
          throw new ConflictException('Você já tem uma assinatura. Use “Pagamento e recibos”.');
        const license = (await currentLicenses(tx, tenantId)).get(tenantId);
        return {
          // Quem assina durante o teste não perde os dias que faltam.
          trialEnd: license?.origin === 'INITIAL' ? license.validTo : null,
          plan: await tx.plan.findFirst({ where: { id: planId, archivedAt: null } }),
          account: await tx.billingAccount.findUnique({ where: { tenantId } }),
          name: (await this.companies.listNames(tx, tenantId))[0]?.legalName ?? identity.name,
        };
      },
    );
    if (!plan) throw new NotFoundException('Plano não encontrado.');
    return this.payments.checkoutUrl({
      tenantId,
      customerId:
        account?.stripeCustomerId ?? (await this.#openAccount(tenantId, name, identity.email)),
      priceId: plan.stripePriceId,
      price: plan.price,
      interval: plan.interval,
      trialEnd,
      successUrl: `${this.config.WEB_ORIGIN}${PAGE}?pagamento=ok`,
      cancelUrl: `${this.config.WEB_ORIGIN}${PAGE}`,
    });
  }

  async #openAccount(tenantId: string, name: string, email: string): Promise<string> {
    const stripeCustomerId = await this.payments.createCustomer({ tenantId, name, email });
    return this.database.withTenant(tenantId, async (tx) => {
      await tx.billingAccount.createMany({
        data: { tenantId, stripeCustomerId },
        skipDuplicates: true,
      });
      const account = await tx.billingAccount.findUniqueOrThrow({ where: { tenantId } });
      return account.stripeCustomerId;
    });
  }

  /** Endereço em que o cliente troca o cartão, vê os recibos e cancela. */
  async portal(tenantId: string): Promise<string> {
    const account = await this.database.withTenant(tenantId, (tx) =>
      tx.billingAccount.findUnique({ where: { tenantId } }),
    );
    if (!account) throw new NotFoundException('Você ainda não tem uma assinatura.');
    return this.payments.portalUrl(account.stripeCustomerId, `${this.config.WEB_ORIGIN}${PAGE}`);
  }

  /**
   * Copia a assinatura do Stripe e ajusta a licença. Os avisos chegam repetidos e fora de ordem: por
   * isso, o conteúdo deles é ignorado e a situação atual é lida de novo.
   */
  async sync(stripeSubscriptionId: string): Promise<void> {
    const readAt = new Date();
    const snapshot = await this.payments.subscription(stripeSubscriptionId);
    const tenantId = snapshot?.tenantId;
    if (!snapshot || !tenantId || !uuid.safeParse(tenantId).success) {
      this.#logger.warn(`Assinatura ${stripeSubscriptionId} não foi criada pelo EloideERP.`);
      return;
    }
    await this.database.withTenant(tenantId, (tx) => this.#save(tx, tenantId, snapshot, readAt));
  }

  async #save(
    tx: TenantTransaction,
    tenantId: string,
    snapshot: SubscriptionSnapshot,
    readAt: Date,
  ): Promise<void> {
    await lockLicense(tx, tenantId);
    const account = await tx.billingAccount.findUnique({ where: { tenantId } });
    const plan = await tx.plan.findUnique({ where: { stripeProductId: snapshot.productId } });
    if (account?.stripeCustomerId !== snapshot.customerId || !plan) {
      this.#logger.error(`Assinatura ${snapshot.id} não confere com o cliente ou com um plano.`);
      return;
    }

    const where = { tenantId, stripeSubscriptionId: snapshot.id };
    const existing = await tx.subscription.findUnique({
      where: { tenantId_stripeSubscriptionId: where },
    });
    // Outra leitura, mais nova, já foi gravada.
    if (existing && existing.syncedAt > readAt) return;
    const { status, price, interval, currentPeriodEnd, cancelAt, startedAt } = snapshot;
    const data = {
      planId: plan.id,
      status,
      price,
      interval,
      currentPeriodEnd,
      cancelAt,
      syncedAt: readAt,
    };
    const id = existing?.id ?? randomUUID();
    if (existing) {
      await tx.subscription.update({ where: { tenantId_id: { tenantId, id } }, data });
    } else {
      await tx.subscription.create({ data: { ...data, ...where, id, startedAt } });
    }

    const license = (await currentLicenses(tx, tenantId)).get(tenantId);
    const isFromThis = license?.subscriptionId === id;
    if (GRANTS.includes(status)) {
      const has = new Set(license?.capabilities);
      const isSame =
        has.size === plan.capabilities.length && plan.capabilities.every((item) => has.has(item));
      if (!isFromThis || !isSame) {
        await grantLicense(tx, { capabilities: plan.capabilities, subscriptionId: id });
      }
    } else if (isFromThis && !NOT_STARTED.includes(status)) {
      // Uma licença dada por quem administra não acaba com a assinatura.
      await endLicense(tx);
    }
  }
}
