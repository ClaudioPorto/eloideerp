import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import Stripe from 'stripe';
import { Prisma } from '../../../generated/prisma/client.ts';
import type { BillingInterval, SubscriptionStatus } from '../../../generated/prisma/enums.ts';
import { APP_CONFIG, type AppConfig } from '../../../shared/config/config.ts';
import { PaymentGateway, type SubscriptionSnapshot } from './payment-gateway.ts';

const CURRENCY = 'brl';
const TIMEOUT_MS = 10_000;
/** Separa, no painel do Stripe, os pagamentos abertos por aqui. O fim é aleatório, como o Stripe pede. */
const INTEGRATION = 'eloideerp-assinatura-qkzvhtmb';

/** Centavos, como o Stripe usa. */
const toCents = (amount: Prisma.Decimal): number => amount.mul(100).toNumber();

/** O Stripe chama de `month` e `year`. */
const toStripe = (interval: BillingInterval) => (interval === 'YEAR' ? 'year' : 'month');

/** O Stripe não aceita um teste que acaba em menos de dois dias. */
const MIN_TRIAL_MS = 48 * 60 * 60 * 1000 + 5 * 60 * 1000;

const fromSeconds = (seconds: number): Date => new Date(seconds * 1000);

const idOf = (value: string | { id: string }): string =>
  typeof value === 'string' ? value : value.id;

export function toSnapshot(subscription: Stripe.Subscription): SubscriptionSnapshot | null {
  const [item] = subscription.items.data;
  if (!item) return null;
  const { cancel_at: cancelAt, cancel_at_period_end: endsWithPeriod } = subscription;
  const currentPeriodEnd = fromSeconds(item.current_period_end);
  return {
    id: subscription.id,
    tenantId: subscription.metadata.tenant_id ?? null,
    customerId: idOf(subscription.customer),
    productId: idOf(item.price.product),
    status: subscription.status.toUpperCase() as SubscriptionStatus,
    price: new Prisma.Decimal(item.price.unit_amount ?? 0).div(100),
    interval: item.price.recurring?.interval === 'year' ? 'YEAR' : 'MONTH',
    currentPeriodEnd,
    cancelAt: cancelAt ? fromSeconds(cancelAt) : endsWithPeriod ? currentPeriodEnd : null,
    startedAt: fromSeconds(subscription.start_date),
  };
}

@Injectable()
export class StripeGateway extends PaymentGateway {
  readonly #logger = new Logger('Stripe');
  readonly #stripe: Stripe | null;
  readonly #webhookSecret: string;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    super();
    const { STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: secret, STRIPE_API_URL: api } = config;
    if (!key !== !secret) {
      this.#logger.error(
        'Cobrança desligada: defina STRIPE_SECRET_KEY e STRIPE_WEBHOOK_SECRET juntas.',
      );
    }
    this.#webhookSecret = secret ?? '';
    const url = api ? new URL(api) : undefined;
    this.#stripe =
      key && secret
        ? new Stripe(key, {
            timeout: TIMEOUT_MS,
            maxNetworkRetries: 1,
            telemetry: false,
            ...(url && { protocol: 'http', host: url.hostname, port: url.port }),
          })
        : null;
  }

  get isEnabled(): boolean {
    return this.#stripe !== null;
  }

  createPlan(plan: { id: string; name: string; price: Prisma.Decimal; interval: BillingInterval }) {
    return this.#call(async (stripe) => {
      const product = await stripe.products.create(
        {
          name: plan.name,
          default_price_data: {
            currency: CURRENCY,
            unit_amount: toCents(plan.price),
            recurring: { interval: toStripe(plan.interval) },
          },
        },
        { idempotencyKey: `plan-${plan.id}` },
      );
      return { productId: product.id, priceId: idOf(product.default_price!) };
    });
  }

  changePrice(plan: {
    productId: string;
    priceId: string;
    price: Prisma.Decimal;
    interval: BillingInterval;
  }) {
    return this.#call(async (stripe) => {
      const price = await stripe.prices.create({
        product: plan.productId,
        currency: CURRENCY,
        unit_amount: toCents(plan.price),
        recurring: { interval: toStripe(plan.interval) },
      });
      // O preço padrão do produto não pode ser desativado: ele troca antes.
      await stripe.products.update(plan.productId, { default_price: price.id });
      await stripe.prices.update(plan.priceId, { active: false });
      return price.id;
    });
  }

  updateProduct(productId: string, change: { name?: string; active?: boolean }) {
    return this.#call(async (stripe) => {
      await stripe.products.update(productId, change);
    });
  }

  createCustomer({ tenantId, name, email }: { tenantId: string; name: string; email: string }) {
    return this.#call(async (stripe) => {
      const customer = await stripe.customers.create(
        { name, email, preferred_locales: ['pt-BR'], metadata: { tenant_id: tenantId } },
        // Dois cliques ao mesmo tempo não criam dois clientes.
        { idempotencyKey: `customer-${tenantId}` },
      );
      return customer.id;
    });
  }

  checkoutUrl(checkout: {
    tenantId: string;
    customerId: string;
    priceId: string;
    price: Prisma.Decimal;
    interval: BillingInterval;
    trialEnd: Date | null;
    successUrl: string;
    cancelUrl: string;
  }) {
    const { customerId: customer, trialEnd } = checkout;
    const hasTrial = trialEnd !== null && trialEnd.getTime() - Date.now() > MIN_TRIAL_MS;
    return this.#call(async (stripe) => {
      // Duas páginas abertas poderiam virar duas assinaturas.
      const open = await stripe.checkout.sessions.list({ customer, status: 'open', limit: 100 });
      await Promise.all(open.data.map(({ id }) => stripe.checkout.sessions.expire(id)));

      const session: Stripe.Checkout.SessionCreateParams = {
        mode: 'subscription',
        integration_identifier: INTEGRATION,
        customer,
        line_items: [{ price: checkout.priceId, quantity: 1 }],
        subscription_data: {
          metadata: { tenant_id: checkout.tenantId },
          ...(hasTrial && { trial_end: Math.floor(trialEnd.getTime() / 1000) }),
        },
        success_url: checkout.successUrl,
        cancel_url: checkout.cancelUrl,
        locale: 'pt-BR',
      };
      // O Pix Automático pede o valor e a frequência que a pessoa autoriza no banco.
      const withPix: Stripe.Checkout.SessionCreateParams = {
        ...session,
        payment_method_options: {
          pix: {
            mandate_options: {
              amount: toCents(checkout.price),
              payment_schedule: checkout.interval === 'YEAR' ? 'yearly' : 'monthly',
            },
          },
        },
      };
      const { url } = await stripe.checkout.sessions.create(withPix).catch((error: unknown) => {
        // A conta do Stripe pode não ter o Pix: aí a página abre com os outros meios.
        const isAboutPix =
          error instanceof Stripe.errors.StripeInvalidRequestError &&
          /pix/i.test(`${error.param} ${error.message}`);
        if (!isAboutPix) throw error;
        return stripe.checkout.sessions.create(session);
      });
      return url!;
    });
  }

  portalUrl(customer: string, returnUrl: string) {
    return this.#call(async (stripe) => {
      const { url } = await stripe.billingPortal.sessions.create({
        customer,
        return_url: returnUrl,
        locale: 'pt-BR',
      });
      return url;
    });
  }

  subscription(id: string) {
    return this.#call(async (stripe) => toSnapshot(await stripe.subscriptions.retrieve(id)));
  }

  readNotice(body: Buffer, signature: string): string | null {
    if (!this.#stripe) throw unavailable();
    let event: Stripe.Event;
    try {
      event = this.#stripe.webhooks.constructEvent(body, signature, this.#webhookSecret);
    } catch {
      throw new BadRequestException('Aviso sem assinatura válida.');
    }
    return event.type.startsWith('customer.subscription.')
      ? (event.data.object as Stripe.Subscription).id
      : null;
  }

  /** A falha do Stripe vira uma mensagem para a pessoa. O log leva só o tipo e o código dela. */
  async #call<T>(work: (stripe: Stripe) => Promise<T>): Promise<T> {
    if (!this.#stripe) throw unavailable();
    try {
      return await work(this.#stripe);
    } catch (error) {
      if (!(error instanceof Stripe.errors.StripeError)) throw error;
      const { type, code, param, requestId } = error;
      this.#logger.error(
        `Stripe recusou: ${[type, code, param, requestId].filter(Boolean).join(' ')}`,
      );
      throw new ServiceUnavailableException(
        'A cobrança não respondeu como esperado. Tente de novo em alguns minutos.',
      );
    }
  }
}

const unavailable = () => new ServiceUnavailableException('A cobrança ainda não foi configurada.');
