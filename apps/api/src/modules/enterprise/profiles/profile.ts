import type {
  CompanySize,
  Framework,
  TaxMethod,
  TaxRegime,
} from '../../../generated/prisma/enums.ts';

/** Classificação da empresa. Cada campo é independente; as combinações são conferidas à parte. */
export interface Classification {
  legalNature: string;
  framework: Framework;
  size: CompanySize;
  taxRegime: TaxRegime;
}

/** LC 123/2006, art. 18-A: única combinação possível para o MEI. O banco também a exige. */
export const MEI: Classification = {
  legalNature: '2135',
  framework: 'MEI',
  size: 'ME',
  taxRegime: 'SIMPLES_NACIONAL',
};

export function isConsistent(value: Classification): boolean {
  return (
    value.framework !== 'MEI' ||
    (value.legalNature === MEI.legalNature &&
      value.size === MEI.size &&
      value.taxRegime === MEI.taxRegime)
  );
}

/** O recolhimento pelo SIMEI vale para o MEI e só para ele. */
export function taxMethodFor(framework: Framework): TaxMethod | null {
  return framework === 'MEI' ? 'SIMEI' : null;
}
