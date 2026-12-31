'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { primaryButtonClass, secondaryButtonClass } from '../../../components/ui';
import type { ActionResult } from '../../../lib/api-client';
import { openCheckout, openPortal } from '../../../lib/billing-client';

interface LeaveButtonProps {
  /** Nome do que se abre, para o leitor de tela distinguir botões iguais. */
  item?: string;
  className: string;
  open: () => Promise<ActionResult>;
  children: string;
}

/** Leva ao site do Stripe. */
function LeaveButton({ item = '', className, open, children }: LeaveButtonProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  async function leave() {
    setPending(true);
    setError(undefined);
    const result = await open();
    // Quando dá certo, continua ocupado até o navegador sair desta página.
    if (result.ok) return;
    setPending(false);
    setError(result.message);
  }
  // Ao voltar pelo navegador, a página pode reaparecer como estava, com o botão ocupado.
  useEffect(() => {
    const release = () => setPending(false);
    window.addEventListener('pageshow', release);
    return () => window.removeEventListener('pageshow', release);
  }, []);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={pending}
        aria-label={item && `${children} ${item}`}
        onClick={leave}
        className={className}
      >
        {pending ? 'Abrindo…' : children}
      </button>
      <p role="alert" className="font-medium text-acao empty:hidden">
        {error}
      </p>
    </div>
  );
}

export const SubscribeButton = ({ planId, name }: { planId: string; name: string }) => (
  <LeaveButton item={name} className={primaryButtonClass} open={() => openCheckout(planId)}>
    Assinar
  </LeaveButton>
);

export const PortalButton = ({ children }: { children: string }) => (
  <LeaveButton className={secondaryButtonClass} open={openPortal}>
    {children}
  </LeaveButton>
);

const RETRY_MS = 3_000;
const MAX_TRIES = 10;

/** O aviso do Stripe leva alguns segundos. A tela se atualiza até a assinatura aparecer. */
export function WaitForPayment() {
  const router = useRouter();
  const [tries, setTries] = useState(0);
  const isWaiting = tries < MAX_TRIES;
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setTimeout(() => {
      router.refresh();
      setTries(tries + 1);
    }, RETRY_MS);
    return () => clearTimeout(timer);
  }, [router, tries, isWaiting]);
  return (
    <p role="status">
      {isWaiting
        ? 'Estamos confirmando a sua assinatura. Isso leva alguns segundos.'
        : 'A confirmação está demorando. Abra esta tela de novo em alguns minutos. Não é preciso assinar outra vez.'}
    </p>
  );
}
