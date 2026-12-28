import { z } from 'zod';
import { Prisma } from '../../generated/prisma/client.ts';

/** O que a agenda e os contratos têm em comum na leitura e na mudança dos campos. */

export const MAX_NOTES = 1000;
const NOTES_MESSAGE = `As observações podem ter até ${MAX_NOTES} caracteres.`;

/** Aceita quebra de linha, e nenhum outro caractere de controle. Vazio vira nulo. */
export const notesSchema = z
  .string(NOTES_MESSAGE)
  .transform((text) => text.replaceAll('\r\n', '\n').trim())
  .refine((text) => text.length <= MAX_NOTES && /^(\n|\P{Cc})*$/u.test(text), NOTES_MESSAGE)
  .transform((text) => text || null)
  .nullable();

/** Texto de uma linha que pode ficar vazio. */
export const optionalLineSchema = (maxLength: number, message: string) =>
  z
    .string(message)
    .trim()
    .max(maxLength, message)
    .regex(/^\P{Cc}*$/u, message)
    .transform((text) => text || null)
    .nullable();

export const dateSchema = (message: string) =>
  z.iso.date(message).refine((date) => date >= '2000-01-01' && date <= '2099-12-31', message);

/** Campos que podem faltar em um pedido de mudança. */
export type ChangeOf<Fields> = { [Field in keyof Fields]?: Fields[Field] | undefined };

/** Só o que é diferente do gravado: um pedido repetido não muda nada. */
export function changesOf<Fields extends object>(
  current: Fields,
  change: ChangeOf<Fields>,
): Partial<Fields> {
  return Object.fromEntries(
    Object.entries(change).filter(
      ([field, value]) => value !== undefined && !isSame(value, current[field as keyof Fields]),
    ),
  ) as Partial<Fields>;
}

const isSame = (next: unknown, current: unknown) =>
  next instanceof Prisma.Decimal && current instanceof Prisma.Decimal
    ? next.equals(current)
    : next === current;
