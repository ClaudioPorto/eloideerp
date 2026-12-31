'use client';

import { useState } from 'react';
import { Checkbox } from '../../../components/checkbox';
import { OPTIONAL_RESOURCES, RESOURCES } from '../../../lib/contract';
import type { Capability } from '../../../lib/session';

const FIELD = 'recurso-';

/** O que uma licença ou um plano abre. */
export function ResourceFields({ initial }: { initial: Capability[] }) {
  const [chosen, setChosen] = useState(initial);
  return (
    <fieldset>
      <legend className="font-medium">Recursos</legend>
      {OPTIONAL_RESOURCES.map((resource) => (
        <Checkbox
          key={resource}
          name={`${FIELD}${resource}`}
          checked={chosen.includes(resource)}
          onChange={(checked) =>
            setChosen(checked ? [...chosen, resource] : chosen.filter((item) => item !== resource))
          }
        >
          {RESOURCES[resource]}
        </Checkbox>
      ))}
      <p className="text-sm">O cadastro da empresa está sempre incluído.</p>
    </fieldset>
  );
}

export const readResources = (data: FormData): Capability[] =>
  OPTIONAL_RESOURCES.filter((resource) => data.has(`${FIELD}${resource}`));
