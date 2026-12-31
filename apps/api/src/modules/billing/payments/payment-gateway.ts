import type { Prisma } from '../../../generated/prisma/client.ts';
import type { BillingInterval, SubscriptionStatus } from '../../../generated/prisma/enums.ts';

/** O que interessa de uma assinatura do Stripe. */
export interface SubscriptionSnapshot {
  id: string;
  /** Gravado por nós ao abrir o pagamento. Nulo em uma assinatura criada por fora. */
  tenantId: string | null;
  customerId: string;
  productId: string;
  status: SubscriptionStatus;
  price: Prisma.Decimal;
  interval: BillingInterval;
  currentPeriodEnd: Date;
  cancelAt: Date | null;
  startedAt: Date;
}

/** Onde a cobrança acontece. O número do cartão nunca passa pelo EloideERP. */
export abstract class PaymentGateway {
  /** Falso enquanto as chaves não foram configuradas. */
  abstract readonly isEnabled: boolean;
  /** Repetir com o mesmo `id` devolve o que já foi criado. */
  abstract createPlan(plan: {
    id: string;
    name: string;
    price: Prisma.Decimal;
    interval: BillingInterval;
  }): Promise<{ productId: string; priceId: string }>;
  /** Cria outro preço para as assinaturas novas e deixa de oferecer o anterior. */
  abstract changePrice(plan: {
    productId: string;
    priceId: string;
    price: Prisma.Decimal;
    interval: BillingInterval;
  }): Promise<string>;
  abstract updateProduct(
    productId: string,
    change: { name?: string; active?: boolean },
  ): Promise<void>;
  abstract createCustomer(customer: {
    tenantId: string;
    name: string;
    email: string;
  }): Promise<string>;
  /** Endereço da página de pagamento. Fecha as que o cliente deixou abertas. */
  abstract checkoutUrl(checkout: {
    tenantId: string;
    customerId: string;
    priceId: string;
    price: Prisma.Decimal;
    interval: BillingInterval;
    /** Fim do teste grátis: a primeira cobrança é só depois dele. */
    trialEnd: Date | null;
    successUrl: string;
    cancelUrl: string;
  }): Promise<string>;
  /** Endereço em que o cliente troca o cartão, vê os recibos e cancela. */
  abstract portalUrl(customerId: string, returnUrl: string): Promise<string>;
  abstract subscription(id: string): Promise<SubscriptionSnapshot | null>;
  /**
   * Confere se o aviso veio do Stripe e devolve a assinatura de que ele trata, ou nulo se é sobre
   * outra coisa. Recusa o que não estiver assinado.
   */
  abstract readNotice(body: Buffer, signature: string): string | null;
}
