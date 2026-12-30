import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { lineSchema } from '../../../shared/http/line-schema.ts';
import { optionalLineSchema } from '../fields.ts';
import type { NewProfessional, ProfessionalChange } from './professionals.service.ts';

const MAX_LENGTH = 60;

const fields = {
  name: lineSchema(MAX_LENGTH, `Informe o nome, com até ${MAX_LENGTH} caracteres.`),
  specialty: optionalLineSchema(
    MAX_LENGTH,
    `Diga o que a pessoa faz, com até ${MAX_LENGTH} caracteres.`,
  ),
};

export const newProfessionalSchema: z.ZodType<NewProfessional> = z.object(
  {
    ...fields,
    id: z.uuid('Identificador inválido.'),
    specialty: fields.specialty.default(null),
  },
  'Dados inválidos.',
);

export const professionalChangeSchema: z.ZodType<ProfessionalChange> = z
  .object({ ...fields, archived: z.boolean('Informe se está arquivado.') }, 'Dados inválidos.')
  .partial();

const SPECIALTY = {
  type: String,
  nullable: true,
  maxLength: MAX_LENGTH,
  description: 'O que a pessoa faz',
  example: 'Cabeleireira',
} as const;

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não duplica. */
export class NewProfessionalRequest {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ maxLength: MAX_LENGTH })
  name!: string;

  @ApiProperty({ ...SPECIALTY, required: false })
  specialty?: string | null;
}

export class ProfessionalChangeRequest {
  @ApiProperty({ maxLength: MAX_LENGTH, required: false })
  name?: string;

  @ApiProperty({ ...SPECIALTY, required: false })
  specialty?: string | null;

  @ApiProperty({ required: false, description: 'Falso reativa' })
  archived?: boolean;
}

export class ProfessionalResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty(SPECIALTY)
  specialty!: string | null;

  @ApiProperty()
  archived!: boolean;
}
