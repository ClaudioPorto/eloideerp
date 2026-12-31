import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../src/generated/prisma/client.ts';
import {
  PaymentGateway,
  type SubscriptionSnapshot,
} from '../src/modules/billing/payments/payment-gateway.ts';

export const SIGNATURE = 'assinatura-de-teste';

type Checkout = Parameters<PaymentGateway['checkoutUrl']>[0];

/** No lugar do Stripe. Guarda na memória o que foi pedido. */
export class FakePayments extends PaymentGateway {
  isEnabled = true;
  readonly checkouts: Checkout[] = [];
  readonly customers: { tenantId: string; name: string; email: string }[] = [];
  readonly products = new Map<string, { name?: string; active?: boolean }>();
  readonly subscriptions = new Map<string, SubscriptionSnapshot>();

  createPlan({ id, name }: { id: string; name: string }) {
    this.products.set(`prod_${id}`, { name, active: true });
    return Promise.resolve({ productId: `prod_${id}`, priceId: `price_${id}` });
  }

  changePrice() {
    return Promise.resolve(`price_${randomUUID()}`);
  }

  updateProduct(productId: string, change: { name?: string; active?: boolean }) {
    this.products.set(productId, { ...this.products.get(productId), ...change });
    return Promise.resolve();
  }

  createCustomer(customer: { tenantId: string; name: string; email: string }) {
    this.customers.push(customer);
    return Promise.resolve(`cus_${customer.tenantId}`);
  }

  checkoutUrl(checkout: Checkout) {
    this.checkouts.push(checkout);
    return Promise.resolve('https://checkout.stripe.test/pagar');
  }

  portalUrl(customerId: string) {
    return Promise.resolve(`https://billing.stripe.test/${customerId}`);
  }

  subscription(id: string) {
    return Promise.resolve(this.subscriptions.get(id) ?? null);
  }

  readNotice(body: Buffer, signature: string) {
    if (signature !== SIGNATURE) throw new BadRequestException('Aviso sem assinatura válida.');
    return (JSON.parse(body.toString()) as { subscription: string | null }).subscription;
  }

  /** O que o Stripe responde depois de o cliente pagar o último pagamento aberto. */
  pay(planId: string, change: Partial<SubscriptionSnapshot> = {}): SubscriptionSnapshot {
    const { tenantId, customerId, price, interval } = this.checkouts.at(-1)!;
    const snapshot: SubscriptionSnapshot = {
      id: `sub_${randomUUID()}`,
      tenantId,
      customerId,
      productId: `prod_${planId}`,
      status: 'ACTIVE',
      price: new Prisma.Decimal(price),
      interval,
      currentPeriodEnd: new Date('2090-02-01T12:00:00Z'),
      cancelAt: null,
      startedAt: new Date(),
      ...change,
    };
    this.subscriptions.set(snapshot.id, snapshot);
    return snapshot;
  }
}
