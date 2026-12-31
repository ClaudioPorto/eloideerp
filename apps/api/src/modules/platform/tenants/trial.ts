import { addDays, endOfDay, todayInBrazil } from '../../../shared/time/civil-date.ts';

/** Fim do teste grátis de quem se cadastra agora: `days` dias depois de hoje. Nulo não tem prazo. */
export const trialEnd = (days: number | null, now = new Date()): Date | null =>
  days === null ? null : endOfDay(addDays(todayInBrazil(now), days));
