'use client';

import { Fingerprint } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ActionResult } from '../lib/api-client';
import { remember, useRemembered } from '../lib/device-memory';
import { enableBiometrics, removeDevice, useDeviceUnlock } from '../lib/passkey-client';
import { InlineForm } from './inline-form';
import { cardClass, primaryButtonClass, secondaryButtonClass } from './ui';

function useEnable() {
  const router = useRouter();
  const [result, setResult] = useState<ActionResult>();
  const [pending, setPending] = useState(false);
  async function enable() {
    setPending(true);
    setResult(undefined);
    setResult(await enableBiometrics());
    setPending(false);
    router.refresh();
  }
  return { enable, pending, result };
}

function Problem({ result }: { result?: ActionResult }) {
  return (
    <p role="alert" className="font-medium text-acao empty:hidden">
      {result?.ok === false && result.message}
    </p>
  );
}

/**
 * Convite no painel. Só aparece no aparelho em que a pessoa quis ser lembrada, e some depois que
 * ela responde.
 */
export function BiometricsOffer({ email }: { email: string }) {
  const { enable, pending, result } = useEnable();
  const available = useDeviceUnlock();
  const answer = useRemembered('biometria');
  const remembered = useRemembered('email') === email;
  if (result?.ok) {
    return (
      <p role="status" className={cardClass}>
        Pronto. Na próxima vez, entre com a digital, o rosto ou o PIN deste aparelho.
      </p>
    );
  }
  if (!available || !remembered || answer) return null;
  return (
    <section aria-labelledby="oferta-biometria" className={`${cardClass} flex flex-col gap-3`}>
      <h2 id="oferta-biometria" className="flex items-center gap-2 text-lg font-semibold">
        <Fingerprint aria-hidden="true" className="size-6 shrink-0 text-acao" />
        Entre sem digitar a senha
      </h2>
      <p>Na próxima vez, use a digital, o rosto ou o PIN deste aparelho.</p>
      <Problem result={result} />
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={pending} onClick={enable} className={primaryButtonClass}>
          {pending ? 'Aguarde…' : 'Ativar'}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => remember('biometria', 'recusada')}
          className={secondaryButtonClass}
        >
          Agora não
        </button>
      </div>
    </section>
  );
}

export function EnableBiometrics() {
  const { enable, pending, result } = useEnable();
  const available = useDeviceUnlock();
  const active = useRemembered('biometria') === 'ativa';
  if (available === false) {
    return <p>Este navegador não oferece a entrada por digital, rosto ou PIN.</p>;
  }
  return (
    <div className="flex flex-col items-start gap-2">
      {!active && (
        <button
          type="button"
          disabled={pending || !available}
          onClick={enable}
          className={secondaryButtonClass}
        >
          <Fingerprint aria-hidden="true" className="size-5" />
          {pending ? 'Aguarde…' : 'Ativar neste aparelho'}
        </button>
      )}
      <p role="status" className="empty:hidden">
        {result?.ok && 'Pronto. Na próxima vez, entre sem digitar a senha.'}
      </p>
      <Problem result={result} />
    </div>
  );
}

export function RemoveDevice({ id, name }: { id: string; name: string }) {
  return (
    <InlineForm
      label="Remover"
      item={name}
      submitLabel="Confirmar remoção"
      submit={async () => {
        const result = await removeDevice(id);
        // Pode ser este aparelho: o botão sai da entrada, e o painel não insiste no convite.
        if (result.ok) remember('biometria', 'recusada');
        return result;
      }}
    >
      <p>Esse aparelho volta a pedir a senha.</p>
    </InlineForm>
  );
}
