import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { FeatureCode } from '../../../generated/prisma/enums.ts';

/** O CNPJ tem uma atividade principal e até 99 secundárias. */
const MAX_ACTIVITIES = 100;

export class CnaeResponse {
  @ApiProperty({ example: '9602501', description: 'Código CNAE, sem pontuação' })
  code!: string;

  @ApiProperty({ example: 'Cabeleireiros, manicure e pedicure' })
  name!: string;
}

export class CnaeOptionResponse extends CnaeResponse {
  @ApiProperty({ enum: FeatureCode, isArray: true, description: 'Partes do sistema que ela usa' })
  features!: FeatureCode[];
}

export class FeatureResponse {
  @ApiProperty({ enum: FeatureCode })
  feature!: FeatureCode;

  @ApiProperty({ description: 'Se aparece para a empresa' })
  enabled!: boolean;

  @ApiProperty({ description: 'Se o ramo usa. Sem atividade informada, é sempre verdadeiro' })
  suggested!: boolean;
}

export class ActivitiesResponse {
  @ApiProperty({ type: [CnaeResponse], description: 'A principal em primeiro' })
  activities!: CnaeResponse[];

  @ApiProperty({ type: [FeatureResponse] })
  features!: FeatureResponse[];
}

export const activitiesSchema: z.ZodType<{ codes: string[] }> = z.object(
  {
    codes: z
      .array(z.string().regex(/^\d{7}$/, 'Código CNAE inválido.'), 'Informe as atividades.')
      .max(MAX_ACTIVITIES, `Informe até ${MAX_ACTIVITIES} atividades.`)
      .refine((codes) => new Set(codes).size === codes.length, 'Há atividade repetida.'),
  },
  'Dados inválidos.',
);

export class ActivitiesRequest {
  @ApiProperty({
    type: [String],
    maxItems: MAX_ACTIVITIES,
    example: ['9602501'],
    description: 'Códigos CNAE, a principal em primeiro. Vazia, tudo aparece',
  })
  codes!: string[];
}

export const featureSchema: z.ZodType<{ enabled: boolean }> = z.object(
  { enabled: z.boolean('Diga se é para ligar ou desligar.') },
  'Dados inválidos.',
);

export class FeatureRequest {
  @ApiProperty()
  enabled!: boolean;
}
