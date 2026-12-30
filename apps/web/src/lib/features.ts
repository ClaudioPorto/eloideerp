import type { Company, Feature } from './session';

/** Partes do sistema que dependem do ramo, na ordem em que aparecem para ligar e desligar. */
export const FEATURES: Record<Feature, { label: string; description: string }> = {
  VEHICLES: {
    label: 'Veículos',
    description: 'Combustível, trocas, seguro, IPVA e quanto custa cada km.',
  },
  DRIVER_SHIFTS: {
    label: 'Turnos',
    description: 'Corridas, meta do dia e lucro de quem dirige. Precisa de Veículos.',
  },
  APPOINTMENTS: {
    label: 'Agenda',
    description: 'Atendimentos e visitas com hora marcada e quem atende.',
  },
  STOCK: {
    label: 'Estoque',
    description: 'Quantidades, previsão, compras e comparação de fornecedores.',
  },
};

export const isEnabled = ({ features }: Pick<Company, 'features'>, wanted: Feature): boolean =>
  features.some(({ feature, enabled }) => feature === wanted && enabled);

/** As que aparecem para pelo menos uma das empresas. */
export const enabledFeatures = (companies: Pick<Company, 'features'>[]): Feature[] =>
  (Object.keys(FEATURES) as Feature[]).filter((feature) =>
    companies.some((company) => isEnabled(company, feature)),
  );

/** Apresenta o CNAE com pontuação. */
export const formatCnae = (code: string): string =>
  code.replace(/^(\d{4})(\d)(\d{2})$/, '$1-$2/$3');
