import { useState } from 'react';
import type { ActionResult } from './api-client';

/**
 * Envia com um identificador que só muda depois de salvar: tentar de novo após uma falha de
 * conexão não duplica o registro.
 */
export function useRequestId() {
  const [id, setId] = useState<string>();
  return async (send: (id: string) => Promise<ActionResult>): Promise<ActionResult> => {
    const current = id ?? crypto.randomUUID();
    setId(current);
    const result = await send(current);
    if (result.ok) setId(undefined);
    return result;
  };
}
