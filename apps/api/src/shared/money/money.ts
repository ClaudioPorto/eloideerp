import { z } from 'zod';
import { Prisma } from '../../generated/prisma/client.ts';

/** Até 13 dígitos inteiros e 2 decimais, como em `DECIMAL(15,2)`. */
const MONEY = /^-?\d{1,13}(\.\d{1,2})?$/;

/**
 * Valor em reais recebido como texto, por exemplo "1234.56". Um número JSON é recusado porque
 * passaria por ponto flutuante, e uma terceira casa decimal é recusada em vez de arredondada.
 */
export const moneySchema = (message: string) =>
  z
    .string(message)
    .regex(MONEY, message)
    .transform((value) => new Prisma.Decimal(value));

/** Texto com ponto e sempre duas casas decimais. */
export const moneyToJson = (value: Prisma.Decimal): string => value.toFixed(2);
