import { API_URL } from './api-url';
import type { Plan } from './session';

export interface Offers {
  plans: Plan[];
  /** Dias de teste grátis de quem se cadastra. Nulo não tem prazo. */
  trialDays: number | null;
}

/** Planos à venda e teste grátis, sem exigir conta. Nulo se a API não respondeu. */
export async function getOffers(): Promise<Offers | null> {
  try {
    const response = await fetch(
      `${API_URL}/v1/offers`,
      // A resposta é igual para todos: serve por um minuto, sem acordar o banco a cada visita.
      { next: { revalidate: 60 }, signal: AbortSignal.timeout(10_000) },
    );
    return response.ok ? ((await response.json()) as Offers) : null;
  } catch {
    return null;
  }
}

/** "90 dias grátis". */
export const trialText = (days: number | null): string =>
  days === null ? 'Grátis, sem prazo' : days === 1 ? '1 dia grátis' : `${days} dias grátis`;
