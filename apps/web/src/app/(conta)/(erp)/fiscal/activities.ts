import type { RevenueActivity } from '../../../../lib/session';

export const ACTIVITIES: Record<RevenueActivity, string> = {
  COMMERCE: 'Comércio',
  INDUSTRY: 'Indústria',
  SERVICE: 'Serviços',
  NOT_GROSS_REVENUE: 'Não é receita bruta',
};
