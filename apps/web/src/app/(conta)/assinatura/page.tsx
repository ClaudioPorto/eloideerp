import { Check } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthPage } from '../../../components/auth-page';
import { Chip } from '../../../components/icon-tile';
import { linkClass } from '../../../components/ui';
import { contractTerm, lastDayOf, RESOURCES } from '../../../lib/contract';
import { formatDate, todayInBrazil } from '../../../lib/dates';
import { formatReais } from '../../../lib/money';
import {
  getContract,
  getMe,
  getSubscription,
  type Plan,
  type Subscription,
} from '../../../lib/session';
import { INTERVALS, isOpen, priceText, STATUSES } from '../../../lib/subscriptions';
import { PortalButton, SubscribeButton, WaitForPayment } from './buttons';

export const metadata: Metadata = { title: 'Assinatura' };

const day = (instant: string) => formatDate(todayInBrazil(new Date(instant)));

/** Fica fora das telas da empresa: quem ficou sem contrato precisa conseguir assinar. */
export default async function SubscriptionPage({ searchParams }: PageProps<'/assinatura'>) {
  const me = await getMe();
  if (!me) redirect('/entrar');
  const active = me.memberships.find(({ tenantId }) => tenantId === me.activeTenantId);
  if (!active) redirect('/cadastrar-empresa');
  const contract = await getContract();
  if (!contract) redirect('/entrar');
  const hasAccess = contract.capabilities.includes('COMPANY');
  const back = (
    <Link
      href={hasAccess ? '/conta' : '/sem-contrato'}
      className={`${linkClass} flex min-h-11 items-center self-start`}
    >
      Voltar
    </Link>
  );
  if (active.role !== 'OWNER') {
    return (
      <AuthPage title="Assinatura">
        <p>Só quem cadastrou a empresa cuida da assinatura.</p>
        {back}
      </AuthPage>
    );
  }
  const billing = await getSubscription();
  if (!billing) redirect('/entrar');
  const { subscription, plans } = billing;
  const { pagamento } = await searchParams;
  const { trialEndsAt } = contract;
  return (
    <AuthPage title="Assinatura">
      {subscription && isOpen(subscription) ? (
        <Current subscription={subscription} />
      ) : pagamento === 'ok' ? (
        <WaitForPayment />
      ) : (
        <>
          {hasAccess && <p>{contractTerm(contract)}</p>}
          {trialEndsAt && plans.length > 0 && (
            <p>Assine quando quiser: a cobrança só começa depois do teste.</p>
          )}
          {subscription && <p>Sua assinatura do plano {subscription.plan} foi encerrada.</p>}
          {plans.length > 0 ? (
            <ul className="flex flex-col gap-4">
              {plans.map((plan) => (
                <PlanCard key={plan.id} plan={plan} />
              ))}
            </ul>
          ) : (
            <p>Ainda não há planos à venda.</p>
          )}
          {subscription && <PortalButton>Ver recibos</PortalButton>}
        </>
      )}
      {back}
    </AuthPage>
  );
}

function PlanCard({ plan }: { plan: Plan }) {
  const { id, name, price, interval, capabilities } = plan;
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-areia p-5">
      <h2 className="text-lg font-semibold wrap-anywhere">{name}</h2>
      <p>
        <span className="text-3xl font-bold">{formatReais(price)}</span> {INTERVALS[interval]}
      </p>
      <ul className="flex flex-col gap-1">
        {capabilities.map((capability) => (
          <li key={capability} className="flex items-center gap-2">
            <Check aria-hidden="true" className="size-5 shrink-0 text-sucesso" />
            {RESOURCES[capability]}
          </li>
        ))}
      </ul>
      <SubscribeButton planId={id} name={name} />
    </li>
  );
}

function Current({ subscription }: { subscription: Subscription }) {
  const { plan, status, cancelAt, currentPeriodEnd } = subscription;
  const { label, tone } = STATUSES[status];
  return (
    <>
      <dl className="flex flex-col gap-3 *:flex *:flex-wrap *:justify-between *:gap-x-4">
        <div>
          <dt>Plano</dt>
          <dd className="font-semibold wrap-anywhere">{plan}</dd>
        </div>
        <div>
          <dt>Valor</dt>
          <dd className="font-semibold">{priceText(subscription)}</dd>
        </div>
        <div>
          <dt>Situação</dt>
          <dd>
            <Chip dot tone={tone}>
              {label}
            </Chip>
          </dd>
        </div>
        {!cancelAt && ['ACTIVE', 'TRIALING'].includes(status) && (
          <div>
            <dt>{status === 'TRIALING' ? 'Primeira cobrança' : 'Próxima cobrança'}</dt>
            <dd className="font-semibold">{day(currentPeriodEnd)}</dd>
          </div>
        )}
      </dl>
      {cancelAt && (
        <p>
          Você pediu o cancelamento. O sistema continua aberto até {formatDate(lastDayOf(cancelAt))}
          .
        </p>
      )}
      {status === 'PAST_DUE' && (
        <p>O último pagamento não passou. Confira o cartão para não perder o acesso.</p>
      )}
      {status === 'UNPAID' && (
        <p>As telas da empresa fecharam por falta de pagamento. Pague para voltar a usar.</p>
      )}
      <PortalButton>Pagamento e recibos</PortalButton>
      <p className="text-sm">
        Lá você troca o cartão, baixa os recibos e cancela, no site do Stripe, que cuida dos
        pagamentos.
      </p>
    </>
  );
}
