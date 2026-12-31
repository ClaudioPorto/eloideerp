import { FeatureCode } from '../../../generated/prisma/enums.ts';

export const ALL_FEATURES = Object.values(FeatureCode);

const { VEHICLES, DRIVER_SHIFTS, APPOINTMENTS, STOCK } = FeatureCode;

/**
 * O que cada ramo usa, pelo começo do código CNAE. Vale a primeira linha que combina: as exceções
 * vêm antes da divisão a que pertencem. É só uma sugestão: a pessoa liga e desliga o que quiser.
 */
const RULES: [prefixes: string[], features: FeatureCode[]][] = [
  // Passageiros, motorista de aplicativo (5229-0/99) e entregas rápidas: turnos com corridas.
  [
    ['492', '5229099', '5320'],
    [VEHICLES, DRIVER_SHIFTS, APPOINTMENTS, STOCK],
  ],
  // Cargas, reboque, locação de carros, coleta de lixo e remoção de pacientes.
  [
    ['49', '5229002', '7711', '381', '8622'],
    [VEHICLES, APPOINTMENTS, STOCK],
  ],
  // Oficinas de carros e de motos e bufê: atendem com hora marcada e usam material.
  [
    ['4520', '4543', '5620102'],
    [APPOINTMENTS, STOCK],
  ],
  // Comércio, alimentação, fábricas de alimentos e bebidas e campo.
  [
    ['45', '46', '47', '56', '10', '11', '12', '01', '02', '03', '05', '06', '07', '08', '09'],
    [STOCK],
  ],
  // Outras fábricas, como serralheria e móveis, energia e saneamento, obras e hospedagem.
  [
    ['1', '2', '3', '41', '42', '43', '55'],
    [APPOINTMENTS, STOCK],
  ],
  // Veterinário, saúde, esporte e lazer, consertos, beleza e outros serviços pessoais.
  [
    ['75', '86', '93', '95', '96'],
    [APPOINTMENTS, STOCK],
  ],
];

/** Os demais serviços, como aulas, contabilidade e programação. */
const OTHER_SERVICES = [APPOINTMENTS];

/** O que uma atividade usa. */
export const featuresOf = (code: string) =>
  RULES.find(([prefixes]) => prefixes.some((prefix) => code.startsWith(prefix)))?.[1] ??
  OTHER_SERVICES;

export interface FeatureState {
  feature: FeatureCode;
  /** Se aparece no menu. */
  enabled: boolean;
  /** Se o ramo usa. Sem atividade informada, tudo é sugerido. */
  suggested: boolean;
}

/** Soma o que cada atividade usa, a principal e as outras. `choices` é o que a pessoa mudou. */
export function featureStates(
  codes: string[],
  choices: { feature: FeatureCode; enabled: boolean }[],
): FeatureState[] {
  const suggested = new Set(codes.length === 0 ? ALL_FEATURES : codes.flatMap(featuresOf));
  const chosen = new Map(choices.map(({ feature, enabled }) => [feature, enabled]));
  const isOn = (feature: FeatureCode) => chosen.get(feature) ?? suggested.has(feature);
  return ALL_FEATURES.map((feature) => ({
    feature,
    // Todo turno é de um veículo.
    enabled: isOn(feature) && (feature !== DRIVER_SHIFTS || isOn(VEHICLES)),
    suggested: suggested.has(feature),
  }));
}
