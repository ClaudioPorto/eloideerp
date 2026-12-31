import { z } from 'zod';

export const INVALID_YEAR = 'Informe o ano com quatro dígitos, entre 2000 e 2099.';

/** Ano recebido na URL. */
export const yearQuerySchema: z.ZodType<number> = z
  .string(INVALID_YEAR)
  .regex(/^20\d{2}$/, INVALID_YEAR)
  .transform(Number);

/** Sem ano, a consulta vale para todos. */
export const optionalYearQuerySchema: z.ZodType<number | undefined> = yearQuerySchema.optional();
