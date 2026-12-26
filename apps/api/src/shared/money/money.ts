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

/** O mesmo, sem aceitar negativo: preço, frete. */
export const positiveOrZeroMoneySchema = (message: string) =>
  moneySchema(message).refine((amount) => amount.gte(0), message);

/** Duas casas, com o meio centavo indo para o par mais próximo (ADR-0006). */
export const roundMoney = (value: Prisma.Decimal): Prisma.Decimal =>
  value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_EVEN);

/** Texto com ponto e sempre duas casas decimais. */
export const moneyToJson = (value: Prisma.Decimal): string => value.toFixed(2);
