import { formatDate, todayInBrazil } from './dates';
import type { Capability, Contract } from './session';

export const RESOURCES: Record<Capability, string> = {
  COMPANY: 'Cadastro da empresa',
  FINANCIAL: 'Financeiro',
  FISCAL: 'Fiscal',
};

/** Os que se escolhem em uma licença ou em um plano. O cadastro da empresa vem em todos. */
export const OPTIONAL_RESOURCES = ['FINANCIAL', 'FISCAL'] as const satisfies Capability[];

/** O prazo acaba no primeiro instante do dia seguinte; o usuário vê o último dia que vale. */
export const lastDayOf = (end: string): string => todayInBrazil(new Date(Date.parse(end) - 1));

export function contractTerm({
  contract,
  trialEndsAt,
}: Pick<Contract, 'contract' | 'trialEndsAt'>): string {
  if (trialEndsAt) return `Teste grátis até ${formatDate(lastDayOf(trialEndsAt))}, inclusive.`;
  if (!contract) return 'Acesso inicial, sem contrato e sem prazo.';
  if (!contract.validTo) return 'Sem prazo para acabar.';
  return `Vale até ${formatDate(lastDayOf(contract.validTo))}, inclusive.`;
}

/** Quantos dias antes do fim do teste o sistema passa a avisar. */
const NOTICE_DAYS = 15;

/** Aviso do fim do teste grátis. Nulo enquanto falta muito ou sem teste. */
export function trialNotice(trialEndsAt: string | null, today: string): string | null {
  if (!trialEndsAt) return null;
  const lastDay = lastDayOf(trialEndsAt);
  const days = (Date.parse(lastDay) - Date.parse(today)) / 86_400_000;
  if (days > NOTICE_DAYS) return null;
  if (days <= 0) return 'Hoje é o último dia do seu teste grátis.';
  return `Seu teste grátis acaba em ${days === 1 ? '1 dia' : `${days} dias`}, em ${formatDate(lastDay)}.`;
}
