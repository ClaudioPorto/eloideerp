import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { CompanySize, Framework, TaxMethod, TaxRegime } from '../../../generated/prisma/enums.ts';
import { isConsistent } from './profile.ts';
import type { NewProfile } from './profiles.service.ts';

const MEI_MESSAGE =
  'O MEI precisa ser empresário individual (213-5), com porte ME e optante pelo Simples Nacional.';

export const newProfileSchema: z.ZodType<NewProfile> = z
  .object(
    {
      validFrom: z.iso.date('Informe a data de início no formato AAAA-MM-DD.'),
      legalNature: z
        .string('Informe a natureza jurídica.')
        .transform((value) => value.replace('-', '')),
      framework: z.enum(Framework, 'Enquadramento inválido.'),
      size: z.enum(CompanySize, 'Porte inválido.'),
      taxRegime: z.enum(TaxRegime, 'Regime tributário inválido.'),
    },
    'Dados inválidos.',
  )
  .refine(isConsistent, MEI_MESSAGE);

class ClassificationDto {
  @ApiProperty({ enum: Framework, description: 'Enquadramento' })
  framework!: Framework;

  @ApiProperty({ enum: CompanySize, description: 'Porte. O do MEI é ME' })
  size!: CompanySize;

  @ApiProperty({ enum: TaxRegime, description: 'Regime tributário' })
  taxRegime!: TaxRegime;
}

export class NewProfileRequest extends ClassificationDto {
  @ApiProperty({ format: 'date', description: 'Primeiro dia de validade' })
  validFrom!: string;

  @ApiProperty({ example: '213-5', description: 'Código oficial da natureza jurídica' })
  legalNature!: string;
}

export class LegalNatureResponse {
  @ApiProperty({ example: '2135' })
  code!: string;

  @ApiProperty({ example: 'Empresário (Individual)' })
  name!: string;
}

export class ProfileResponse extends ClassificationDto {
  @ApiProperty({ format: 'date' })
  validFrom!: string;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'Primeiro dia em que deixa de valer',
  })
  validTo!: string | null;

  @ApiProperty({ type: LegalNatureResponse })
  legalNature!: LegalNatureResponse;

  @ApiProperty({ enum: TaxMethod, nullable: true, description: 'Sistemática de recolhimento' })
  taxMethod!: TaxMethod | null;
}
