import { addDays, formatDate } from './dates';
import type { Notice } from './notices';
import type { Agreement, AgreementKind } from './session';

export const AGREEMENT_KINDS: Record<AgreementKind, string> = {
  SERVICE: 'Serviço',
  MAINTENANCE: 'Manutenção',
  SUPPLY: 'Fornecimento',
  RENTAL: 'Aluguel',
  LICENSE: 'Licença',
  WARRANTY: 'Só garantia',
  OTHER: 'Outro',
};

export const SITUATIONS = {
  ativo: { label: 'Ativo', tone: 'success' },
  vencendo: { label: 'A vencer', tone: 'warning' },
  vencido: { label: 'Vencido', tone: 'action' },
  futuro: { label: 'Ainda não começou', tone: 'neutral' },
  encerrado: { label: 'Encerrado', tone: 'neutral' },
} as const;
export type Situation = keyof typeof SITUATIONS;

/** Com quantos dias de antecedência um contrato conta como "a vencer". */
export const SOON_DAYS = 30;

/** "CT-0007". */
export const agreementCode = ({ number }: Pick<Agreement, 'number'>) =>
  `CT-${String(number).padStart(4, '0')}`;

/** Último dia: o do contrato ou, se é só garantia, o dela. Nulo se não tem prazo. */
export const deadlineOf = ({ kind, endDate, warrantyUntil }: Agreement): string | null =>
  kind === 'WARRANTY' ? warrantyUntil : endDate;

export function situationOf(agreement: Agreement, today: string): Situation {
  const deadline = deadlineOf(agreement);
  if (agreement.ended) return 'encerrado';
  if (deadline && deadline < today) return 'vencido';
  if (agreement.startDate > today) return 'futuro';
  return deadline && deadline <= addDays(today, SOON_DAYS) ? 'vencendo' : 'ativo';
}

/**
 * Se a garantia vale hoje. Ela continua depois de encerrado o contrato, a não ser que o registro
 * seja só dela.
 */
export const hasWarranty = (
  { kind, startDate, warrantyUntil, ended }: Agreement,
  today: string,
): boolean =>
  warrantyUntil !== null &&
  startDate <= today &&
  warrantyUntil >= today &&
  !(ended && kind === 'WARRANTY');

const DAY = 86_400_000;

/** "Hoje", "Em 12 dias", "Há 3 dias". */
export function untilText(date: string, today: string): string {
  const days = (Date.parse(date) - Date.parse(today)) / DAY;
  if (days === 0) return 'Hoje';
  const count = `${Math.abs(days)} ${Math.abs(days) === 1 ? 'dia' : 'dias'}`;
  return days > 0 ? `Em ${count}` : `Há ${count}`;
}

/** Os que têm prazo e não foram encerrados, do que vence primeiro ao último. Inclui os vencidos. */
export const renewals = (agreements: Agreement[]) =>
  agreements
    .flatMap((agreement) => {
      const deadline = deadlineOf(agreement);
      return deadline && !agreement.ended ? [{ agreement, deadline }] : [];
    })
    .sort((a, b) => a.deadline.localeCompare(b.deadline));

/** Um ano depois, no mesmo dia. 29 de fevereiro vira 28. */
export function yearAfter(date: string): string {
  const next = `${Number(date.slice(0, 4)) + 1}${date.slice(4)}`;
  return next.endsWith('-02-29') ? next.replace('-29', '-28') : next;
}

export function agreementNotices(agreements: Agreement[], today: string): Notice[] {
  return renewals(agreements)
    .filter(({ deadline }) => deadline <= addDays(today, SOON_DAYS))
    .map(({ agreement, deadline }) => ({
      id: `contrato-${agreement.id}`,
      group: 'agreement',
      title: `${agreement.description}, ${agreement.contact.name}`,
      text: `${deadline < today ? 'Venceu' : 'Vence'} em ${formatDate(deadline)}.`,
      href: `/contratos?busca=${agreementCode(agreement)}`,
      action: 'Renovar ou encerrar',
    }));
}
