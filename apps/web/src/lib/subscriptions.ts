import type { Tone } from '../components/icon-tile';
import { formatReais, toAmount, toCents } from './money';
import type { BillingInterval, Customer, Plan, Subscription, SubscriptionStatus } from './session';

export const INTERVALS: Record<BillingInterval, string> = { MONTH: 'por mês', YEAR: 'por ano' };

/** "R$ 49,90 por mês". */
export const priceText = ({ price, interval }: Pick<Subscription, 'price' | 'interval'>): string =>
  `${formatReais(price)} ${INTERVALS[interval]}`;

/**
 * Quanto o plano anual custa a menos que doze meses do mensal mais barato com os mesmos recursos.
 * Nulo se não há com o que comparar ou se não sai mais barato.
 */
export function yearSavings(plan: Plan, plans: Plan[]): string | null {
  if (plan.interval !== 'YEAR') return null;
  const resources = (of: Plan) => of.capabilities.toSorted().join();
  const monthly = plans
    .filter((other) => other.interval === 'MONTH' && resources(other) === resources(plan))
    .map(({ price }) => toCents(price) * 12n);
  if (monthly.length === 0) return null;
  const savings = monthly.reduce((a, b) => (a < b ? a : b)) - toCents(plan.price);
  return savings > 0n ? toAmount(savings) : null;
}

export const STATUSES: Record<SubscriptionStatus, { label: string; tone: Tone }> = {
  TRIALING: { label: 'Paga depois do teste', tone: 'success' },
  ACTIVE: { label: 'Em dia', tone: 'success' },
  PAST_DUE: { label: 'Pagamento atrasado', tone: 'warning' },
  UNPAID: { label: 'Sem pagamento', tone: 'action' },
  PAUSED: { label: 'Pausada', tone: 'warning' },
  CANCELED: { label: 'Encerrada', tone: 'neutral' },
  INCOMPLETE: { label: 'Não concluída', tone: 'neutral' },
  INCOMPLETE_EXPIRED: { label: 'Não concluída', tone: 'neutral' },
};

const CLOSED: SubscriptionStatus[] = ['CANCELED', 'INCOMPLETE', 'INCOMPLETE_EXPIRED'];

/** Se ainda existe no Stripe: quem tem uma aberta não assina outra. */
export const isOpen = (subscription: Subscription | null): boolean =>
  subscription !== null && !CLOSED.includes(subscription.status);

export const SITUATIONS = {
  teste: { label: 'Em teste', tone: 'neutral' },
  assinante: { label: 'Assinante', tone: 'success' },
  atrasado: { label: 'Pagamento atrasado', tone: 'warning' },
  manual: { label: 'Licença manual', tone: 'neutral' },
  livre: { label: 'Sem prazo', tone: 'neutral' },
  bloqueado: { label: 'Sem acesso', tone: 'action' },
} satisfies Record<string, { label: string; tone: Tone }>;
export type Situation = keyof typeof SITUATIONS;

/** Em uma palavra, como o cliente usa o sistema hoje. */
export function situationOf({ license, subscription }: Customer): Situation {
  if (!license) return 'bloqueado';
  if (license.origin === 'MANUAL') return 'manual';
  if (license.origin === 'SUBSCRIPTION') {
    return subscription?.status === 'PAST_DUE' ? 'atrasado' : 'assinante';
  }
  return license.validTo ? 'teste' : 'livre';
}

/**
 * Quanto as assinaturas pagas rendem por mês. A anual entra com um doze avos. Quem ainda está no
 * teste não paga e fica de fora.
 */
export function monthlyRevenue(customers: Customer[]): string {
  const perYear = customers.reduce((total, { subscription }) => {
    if (!subscription || !['ACTIVE', 'PAST_DUE'].includes(subscription.status)) return total;
    const cents = toCents(subscription.price);
    return total + (subscription.interval === 'YEAR' ? cents : cents * 12n);
  }, 0n);
  return toAmount(perYear / 12n);
}
