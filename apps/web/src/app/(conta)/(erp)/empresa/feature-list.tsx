'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { setFeature } from '../../../../lib/company-client';
import { FEATURES } from '../../../../lib/features';
import type { Company, Feature } from '../../../../lib/session';

interface FeatureListProps {
  companyId: string;
  features: Company['features'];
  /** Se há atividade informada: sem ela, não há sugestão do ramo. */
  hasActivity: boolean;
  canChange: boolean;
}

/** Liga e desliga as partes do sistema que dependem do ramo. Vale na hora. */
export function FeatureList({ companyId, features, hasActivity, canChange }: FeatureListProps) {
  const router = useRouter();
  const id = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const hasVehicles = features.some(({ feature, enabled }) => feature === 'VEHICLES' && enabled);

  async function change(feature: Feature, enabled: boolean) {
    setPending(true);
    setError(undefined);
    const result = await setFeature(companyId, feature, enabled);
    setPending(false);
    if (result.ok) router.refresh();
    else setError(result.message);
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col divide-y divide-areia">
        {features.map(({ feature, enabled, suggested }) => (
          <li key={feature}>
            <label className="flex min-h-11 items-start gap-3 py-3">
              <input
                type="checkbox"
                checked={enabled}
                disabled={!canChange || pending || (feature === 'DRIVER_SHIFTS' && !hasVehicles)}
                onChange={() => change(feature, !enabled)}
                aria-labelledby={`${id}-${feature}`}
                aria-describedby={`${id}-${feature}-detalhe`}
                className="mt-0.5 size-5 shrink-0 accent-acao"
              />
              <span>
                <span id={`${id}-${feature}`} className="font-semibold">
                  {FEATURES[feature].label}
                </span>
                <span id={`${id}-${feature}-detalhe`} className="block text-sm">
                  {FEATURES[feature].description}
                  {hasActivity && (suggested ? ' Sugerido para o seu ramo.' : ' Fora do seu ramo.')}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p role="alert" className="font-medium text-acao empty:hidden">
        {error}
      </p>
    </div>
  );
}
