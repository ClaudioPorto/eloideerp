'use client';

import { RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Field, text } from '../../../../../components/form';
import { InlineForm } from '../../../../../components/inline-form';
import { secondaryButtonClass } from '../../../../../components/ui';
import { endLicense, setLicense, syncSubscription } from '../../../../../lib/billing-client';
import type { Capability } from '../../../../../lib/session';
import { readResources, ResourceFields } from '../../resource-fields';

interface LicenseFormProps {
  customerId: string;
  name: string;
  capabilities: Capability[];
  /** AAAA-MM-DD ou vazio, sem prazo. */
  lastDay: string;
  today: string;
}

export function LicenseForm({ customerId, name, capabilities, lastDay, today }: LicenseFormProps) {
  return (
    <InlineForm
      label="Mudar a licença de"
      item={name}
      look="button"
      submitLabel="Salvar"
      submit={(data) =>
        setLicense(customerId, {
          capabilities: readResources(data),
          lastDay: text(data, 'lastDay') || null,
        })
      }
    >
      <p>Vale na hora e substitui a licença atual.</p>
      <ResourceFields initial={capabilities} />
      <Field
        label="Último dia"
        name="lastDay"
        type="date"
        required={false}
        min={today}
        max="2099-12-31"
        defaultValue={lastDay}
        hint="Em branco, não tem prazo."
      />
    </InlineForm>
  );
}

export function EndLicense({ customerId, name }: { customerId: string; name: string }) {
  return (
    <InlineForm
      label="Encerrar a licença de"
      item={name}
      submitLabel="Confirmar encerramento"
      submit={() => endLicense(customerId)}
    >
      <p>
        As telas do cliente fecham agora. Nada é apagado, e uma licença nova devolve o acesso com
        tudo como estava.
      </p>
    </InlineForm>
  );
}

/** Para quando um aviso do Stripe se perdeu. */
export function SyncButton({ customerId }: { customerId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string>();
  async function sync() {
    setPending(true);
    const result = await syncSubscription(customerId);
    setPending(false);
    setMessage(result.ok ? 'Atualizada.' : result.message);
    router.refresh();
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={pending} onClick={sync} className={secondaryButtonClass}>
        <RefreshCw aria-hidden="true" className="size-5" />
        Atualizar do Stripe
      </button>
      <p role="status">{message}</p>
    </div>
  );
}
