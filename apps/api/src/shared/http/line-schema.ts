import { z } from 'zod';

/** Texto obrigatório de uma linha, sem espaços nas pontas nem caracteres de controle. */
export const lineSchema = (maxLength: number, message: string) =>
  z
    .string(message)
    .trim()
    .min(1, message)
    .max(maxLength, message)
    .regex(/^\P{Cc}*$/u, message);

/** Texto de uma linha que pode ficar vazio. */
export const optionalLineSchema = (maxLength: number, message: string) =>
  z
    .string(message)
    .trim()
    .max(maxLength, message)
    .regex(/^\P{Cc}*$/u, message)
    .transform((text) => text || null)
    .nullable();
