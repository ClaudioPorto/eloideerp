import { z } from 'zod';
import { Prisma } from '../../../generated/prisma/client.ts';

const MAX_PERCENT = 1000;
const MESSAGE = `Informe o lucro em % sobre o custo, de 0 a ${MAX_PERCENT}, com até duas casas decimais.`;

/** Texto, como o dinheiro: um número JSON passaria por ponto flutuante. */
export const profitPercentSchema = z
  .string(MESSAGE)
  .regex(/^\d{1,4}(\.\d{1,2})?$/, MESSAGE)
  .transform((value) => new Prisma.Decimal(value))
  .refine((percent) => percent.lte(MAX_PERCENT), MESSAGE);

export const PROFIT_PERCENT_API = {
  type: String,
  example: '30',
  description: 'Lucro desejado, em % sobre o custo. Texto, com ponto e até duas casas decimais',
} as const;
