import type { ActionResult } from '../../../../lib/api-client';

/** Opções de uma lista de seleção: identificador e nome. */
export const byId = (items: { id: string; name: string }[]) =>
  Object.fromEntries(items.map(({ id, name }) => [id, name]));

export const INVALID_AMOUNT: ActionResult = {
  ok: false,
  message: 'Informe o valor em reais, como 1.234,56.',
};
