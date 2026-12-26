import { z } from 'zod';
import { Prisma } from '../../generated/prisma/client.ts';

/** Número JSON é recusado: passaria por ponto flutuante. */
export const quantityOrZeroSchema = (message: string) =>
  z
    .string(message)
    .regex(/^\d{1,6}(\.\d{1,3})?$/, message)
    .transform((value) => new Prisma.Decimal(value));

export const quantitySchema = (message: string) =>
  quantityOrZeroSchema(message).refine((quantity) => quantity.gt(0), message);

export const QUANTITY_API = {
  example: '1.5',
  description: 'Texto, com ponto e até três casas decimais',
} as const;
