import type { Plan, Subscription } from '../../../generated/prisma/client.ts';
import type { SubscriptionStatus } from '../../../generated/prisma/enums.ts';

/** Dão direito ao plano. Com pagamento atrasado também: o Stripe ainda está tentando cobrar. */
export const GRANTS: SubscriptionStatus[] = ['ACTIVE', 'TRIALING', 'PAST_DUE'];

/** Ainda existem no Stripe: assinar de novo cobraria duas vezes. */
export const OPEN: SubscriptionStatus[] = [...GRANTS, 'UNPAID', 'PAUSED'];

/** Começou a assinar e não chegou a pagar: não muda a licença que já existe. */
export const NOT_STARTED: SubscriptionStatus[] = ['INCOMPLETE', 'INCOMPLETE_EXPIRED'];

export type SubscriptionWithPlan = Subscription & { plan: Plan };

/** A que interessa: uma aberta ou, sem ela, a mais nova que chegou a valer. */
export function mainSubscription<T extends Subscription>(subscriptions: T[]): T | null {
  const started = subscriptions
    .filter(({ status }) => !NOT_STARTED.includes(status))
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  return started.find(({ status }) => OPEN.includes(status)) ?? started[0] ?? null;
}
