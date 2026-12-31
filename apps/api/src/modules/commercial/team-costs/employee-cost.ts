import type { Prisma } from '../../../generated/prisma/client.ts';
import { roundMoney } from '../../../shared/money/money.ts';

export interface ChargeRates {
  fgtsPercent: Prisma.Decimal;
  /** INSS que a empresa paga além do que desconta do empregado. */
  employerPercent: Prisma.Decimal;
}

/**
 * Quanto custa, por mês, um empregado que recebe `pay`. O 13º e o terço de férias são divididos
 * pelos 12 meses; o salário das férias já está neles. O FGTS e o INSS da empresa incidem sobre tudo.
 */
export function employeeCost(pay: Prisma.Decimal, { fgtsPercent, employerPercent }: ChargeRates) {
  const thirteenth = roundMoney(pay.dividedBy(12));
  const vacationBonus = roundMoney(pay.dividedBy(36));
  const base = pay.plus(thirteenth).plus(vacationBonus);
  const percentOfBase = (percent: Prisma.Decimal) => roundMoney(base.times(percent).dividedBy(100));
  const fgts = percentOfBase(fgtsPercent);
  const socialSecurity = percentOfBase(employerPercent);
  return {
    ...{ thirteenth, vacationBonus, fgts, socialSecurity },
    total: base.plus(fgts).plus(socialSecurity),
  };
}
