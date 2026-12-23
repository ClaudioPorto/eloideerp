import type { Framework } from './session';

const FRAMEWORKS: Record<Framework, string> = {
  MEI: 'MEI',
  ME: 'Microempresa (ME)',
  EPP: 'Empresa de pequeno porte (EPP)',
  NONE: 'Sem enquadramento especial',
};

/** `validFrom` vem como AAAA-MM-DD. Não passa por `Date`, que mudaria o dia conforme o fuso. */
export function describeProfile(profile: { framework: Framework; validFrom: string }): string {
  return `${FRAMEWORKS[profile.framework]} desde ${profile.validFrom.split('-').reverse().join('/')}`;
}
