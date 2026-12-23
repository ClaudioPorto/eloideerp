import type { Framework, Profile } from './session';

const FRAMEWORKS: Record<Framework, string> = {
  MEI: 'MEI',
  ME: 'Microempresa (ME)',
  EPP: 'Empresa de pequeno porte (EPP)',
  NONE: 'Sem enquadramento especial',
};

const TAX_REGIMES: Record<Profile['taxRegime'], string> = {
  SIMPLES_NACIONAL: 'Simples Nacional',
  LUCRO_PRESUMIDO: 'Lucro presumido',
  LUCRO_REAL: 'Lucro real',
};

export const describeFramework = (framework: Framework) => FRAMEWORKS[framework];

export function describeTaxRegime({
  taxRegime,
  taxMethod,
}: Pick<Profile, 'taxRegime' | 'taxMethod'>): string {
  return taxMethod ? `${TAX_REGIMES[taxRegime]} (${taxMethod})` : TAX_REGIMES[taxRegime];
}

/** `validTo` é o primeiro dia em que o perfil deixa de valer. */
export function describePeriod({
  validFrom,
  validTo,
}: Pick<Profile, 'validFrom' | 'validTo'>): string {
  return validTo
    ? `De ${brazilian(validFrom)} até antes de ${brazilian(validTo)}`
    : `Desde ${brazilian(validFrom)}`;
}

/** A data vem como AAAA-MM-DD. Não passa por `Date`, que mudaria o dia conforme o fuso. */
const brazilian = (date: string) => date.split('-').reverse().join('/');
