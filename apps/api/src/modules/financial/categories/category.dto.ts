import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { FinancialCategoryKind } from '../../../generated/prisma/enums.ts';
import {
  nameSchema,
  NEW_ID,
  newIdSchema,
  RegistryChangeRequest,
  registryFields,
} from '../registry.ts';
import type { CategoryChange, CategoryCreation } from './categories.service.ts';

const parentIdSchema = z.uuid('Categoria pai inválida.').nullable().optional();
const PARENT_ID = {
  type: String,
  format: 'uuid',
  nullable: true,
  description: 'Categoria pai, do mesmo tipo. Nulo na categoria principal',
} as const;

export const newCategorySchema: z.ZodType<CategoryCreation> = z.object(
  {
    id: newIdSchema,
    name: nameSchema,
    kind: z.enum(FinancialCategoryKind, 'Tipo de categoria inválido.'),
    parentId: parentIdSchema,
  },
  'Dados inválidos.',
);

export const categoryChangeSchema: z.ZodType<CategoryChange> = z
  .object({ ...registryFields, parentId: parentIdSchema }, 'Dados inválidos.')
  .refine(
    (change) => Object.values(change).some((value) => value !== undefined),
    'Informe o que mudar.',
  );

export class NewCategoryRequest {
  @ApiProperty(NEW_ID)
  id?: string;

  @ApiProperty({ maxLength: 60 })
  name!: string;

  @ApiProperty({ enum: FinancialCategoryKind })
  kind!: FinancialCategoryKind;

  @ApiProperty({ ...PARENT_ID, required: false })
  parentId?: string | null;
}

export class CategoryChangeRequest extends RegistryChangeRequest {
  @ApiProperty({ ...PARENT_ID, required: false })
  parentId?: string | null;
}

export class CategoryResponse extends NewCategoryRequest {
  @ApiProperty({ format: 'uuid' })
  declare id: string;

  @ApiProperty(PARENT_ID)
  declare parentId: string | null;

  @ApiProperty()
  archived!: boolean;
}
