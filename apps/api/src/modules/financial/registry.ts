import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { Prisma } from '../../generated/prisma/client.ts';
import { lineSchema } from '../../shared/http/line-schema.ts';

/** O que contas e categorias têm em comum: nome, arquivamento e pertencer a uma empresa. */

const MAX_NAME = 60;

export const nameSchema = lineSchema(MAX_NAME, `Informe o nome, com até ${MAX_NAME} caracteres.`);

/** Quem envia pode escolher o `id`: repetir o pedido com o mesmo não duplica. */
export const newIdSchema = z.uuid('Identificador inválido.').optional();
export const NEW_ID = {
  format: 'uuid',
  required: false,
  description: 'Gerado por quem envia; sem ele, a API cria um',
} as const;

export interface RegistryChange {
  name?: string | undefined;
  archived?: boolean | undefined;
}

export const registryFields = {
  name: nameSchema.optional(),
  archived: z.boolean('Informe se está arquivada.').optional(),
};

export const registryChangeSchema: z.ZodType<RegistryChange> = z
  .object(registryFields, 'Dados inválidos.')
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

/** Como `difference`, para cadastros com outros campos além do nome. */
export function registryUpdate<Fields extends object>(
  current: Fields & { archivedAt: Date | null },
  {
    archived,
    ...fields
  }: { [Field in keyof Fields]?: Fields[Field] | undefined } & {
    archived?: boolean | undefined;
  },
) {
  const changed = Object.fromEntries(
    Object.entries(fields).filter(
      ([field, value]) => value !== undefined && !isSame(value, current[field as keyof Fields]),
    ),
  );
  const toggled = archived !== undefined && archived !== (current.archivedAt !== null);
  return {
    data: { ...changed, ...(toggled && { archivedAt: archived ? new Date() : null }) },
    events: [
      ...(Object.keys(changed).length > 0 ? (['CHANGED'] as const) : []),
      ...(toggled ? ([archived ? 'ARCHIVED' : 'RESTORED'] as const) : []),
    ],
  };
}

const isSame = (next: unknown, current: unknown) =>
  next instanceof Prisma.Decimal && current instanceof Prisma.Decimal
    ? next.equals(current)
    : next === current;

type RegistryEvent = 'RENAMED' | 'ARCHIVED' | 'RESTORED';
