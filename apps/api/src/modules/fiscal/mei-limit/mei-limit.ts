import { Prisma } from '../../../generated/prisma/client.ts';

/**
 * - `WITHIN`: abaixo do ponto de aviso;
 * - `NEAR`: perto do limite ou exatamente nele;
 * - `EXCEEDED`: passou do limite, mas não da tolerância;
 * - `EXCEEDED_TOLERANCE`: passou também da tolerância.
 */
export const LIMIT_STATUSES = ['WITHIN', 'NEAR', 'EXCEEDED', 'EXCEEDED_TOLERANCE'] as const;
export type LimitStatus = (typeof LIMIT_STATUSES)[number];

/** Ponto do aviso. É escolha do produto, e não regra fiscal. */
const NEAR_PERCENT = 80;

export interface LimitRule {
  annualAmount: Prisma.Decimal;
  monthlyAmount: Prisma.Decimal;
  tolerancePercent: number;
}

export interface LimitUse {
  amount: Prisma.Decimal;
  /** Meses que formaram o limite; 12 fora do ano de abertura. */
  months: number;
  usedPercent: Prisma.Decimal;
  /** O que ainda cabe no limite; negativo depois dele. */
  remaining: Prisma.Decimal;
  status: LimitStatus;
}

/**
 * Compara a receita bruta do ano com o limite. No ano de abertura, o limite é o valor mensal vezes
 * os meses até dezembro, e o mês incompleto conta inteiro (LC 123/2006, art. 18-A, § 2º).
 */
export function useOfLimit(
  rule: LimitRule,
  year: number,
  startedOn: string,
  revenue: Prisma.Decimal,
): LimitUse {
  const [startYear, startMonth] = startedOn.split('-').map(Number) as [number, number];
  const months = startYear === year ? 13 - startMonth : 12;
  // Doze vezes o valor mensal arredondado passaria do limite anual em centavos.
  const amount =
    months === 12
      ? rule.annualAmount
      : Prisma.Decimal.min(rule.annualAmount, rule.monthlyAmount.times(months));
  const upTo = (percent: number) => amount.times(percent).dividedBy(100);

  let status: LimitStatus = 'WITHIN';
  if (revenue.greaterThan(upTo(100 + rule.tolerancePercent))) status = 'EXCEEDED_TOLERANCE';
  else if (revenue.greaterThan(amount)) status = 'EXCEEDED';
  else if (revenue.greaterThanOrEqualTo(upTo(NEAR_PERCENT))) status = 'NEAR';

  return {
    amount,
    months,
    // Para baixo: 99,99% não pode aparecer como limite atingido.
    usedPercent: revenue.times(100).dividedBy(amount).toDecimalPlaces(1, Prisma.Decimal.ROUND_DOWN),
    remaining: amount.minus(revenue),
    status,
  };
}
