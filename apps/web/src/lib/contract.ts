import { formatDate, todayInBrazil } from './dates';
import type { Contract } from './session';

/** O prazo acaba no primeiro instante do dia seguinte; o usuário vê o último dia que vale. */
export function contractTerm(contract: Contract['contract']): string {
  if (!contract) return 'Acesso inicial, sem contrato e sem prazo.';
  if (!contract.validTo) return 'Sem prazo para acabar.';
  const lastDay = todayInBrazil(new Date(Date.parse(contract.validTo) - 1));
  return `Vale até ${formatDate(lastDay)}, inclusive.`;
}
