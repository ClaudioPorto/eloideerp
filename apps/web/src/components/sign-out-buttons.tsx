'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { secondaryButtonClass } from './ui';
import type { ActionResult } from '../lib/api-client';
import { signOut, signOutEverywhere } from '../lib/auth-client';

/** Sai e volta à entrada. `error` diz por que não deu. */
export function useSignOut() {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function run(action: () => Promise<ActionResult>) {
    setPending(true);
    setError(undefined);
    const result = await action();
    if (result.ok) {
      router.replace('/entrar');
      // Descarta páginas guardadas pelo navegador com dados do usuário.
      router.refresh();
      return;
    }
    setPending(false);
    setError(result.message);
  }

  return { run, pending, error };
}

export function SignOutButtons() {
  const { run, pending, error } = useSignOut();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() => run(signOut)}
          className={secondaryButtonClass}
        >
          Sair
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => run(signOutEverywhere)}
          className={secondaryButtonClass}
        >
          Sair de todos os aparelhos
        </button>
      </div>
      <p role="alert" className="font-medium text-acao empty:hidden">
        {error}
      </p>
    </div>
  );
}
