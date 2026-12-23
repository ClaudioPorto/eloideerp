import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

/** O que contas e categorias têm em comum: nome, arquivamento e pertencer a uma empresa. */

const MAX_NAME = 60;
const NAME_MESSAGE = `Informe o nome, com até ${MAX_NAME} caracteres.`;

export const nameSchema = z
  .string(NAME_MESSAGE)
  .trim()
  .min(1, NAME_MESSAGE)
  .max(MAX_NAME, NAME_MESSAGE)
  .regex(/^\P{Cc}*$/u, NAME_MESSAGE);

export interface RegistryChange {
  name?: string | undefined;
  archived?: boolean | undefined;
}

export const registryChangeSchema: z.ZodType<RegistryChange> = z
  .object(
    {
      name: nameSchema.optional(),
      archived: z.boolean('Informe se está arquivada.').optional(),
    },
    'Dados inválidos.',
  )
  .refine(
    ({ name, archived }) => name !== undefined || archived !== undefined,
    'Informe o que mudar.',
  );

export class RegistryChangeRequest {
  @ApiProperty({ maxLength: MAX_NAME, required: false })
  name?: string;

  @ApiProperty({ required: false, description: 'Falso reativa' })
  archived?: boolean;
}

/** Empresa em que o usuário age. O tenant vem da sessão. */
export interface CompanyTarget {
  tenantId: string;
  companyId: string;
  userId: string;
}

/** O que muda em relação ao registro atual. Pedido repetido não muda nada. */
export function difference(
  current: { name: string; archivedAt: Date | null },
  change: RegistryChange,
): { data: { name?: string; archivedAt?: Date | null }; events: RegistryEvent[] } {
  const { name, archived } = change;
  const renamed = name !== undefined && name !== current.name;
  const toggled = archived !== undefined && archived !== (current.archivedAt !== null);
  return {
    data: {
      ...(renamed && { name }),
      ...(toggled && { archivedAt: archived ? new Date() : null }),
    },
    events: [
      ...(renamed ? (['RENAMED'] as const) : []),
      ...(toggled ? ([archived ? 'ARCHIVED' : 'RESTORED'] as const) : []),
    ],
  };
}

type RegistryEvent = 'RENAMED' | 'ARCHIVED' | 'RESTORED';
