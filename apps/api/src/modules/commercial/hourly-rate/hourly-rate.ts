import { Prisma } from '../../../generated/prisma/client.ts';
import { roundMoney } from '../../../shared/money/money.ts';

type Decimal = Prisma.Decimal;

export interface SelfEmployedRates {
  minimumWage: Decimal;
  dasPercent: Decimal;
  dasServiceAmount: Decimal;
  contributionCeiling: Decimal;
  simplifiedDiscount: Decimal;
  exemptUpTo: Decimal;
  reductionUpTo: Decimal;
  reductionAmount: Decimal;
  reductionFactor: Decimal;
  brackets: { above: Decimal; percent: Decimal; deduction: Decimal }[];
}

export interface RatePlan {
  desiredPay: Decimal;
  workExpenses: Decimal;
  daysPerMonth: number;
  hoursPerDay: Decimal;
}

/** O MEI paga o DAS; quem só tem CPF, INSS e imposto de renda sobre o que recebe. */
export type SelfEmployedCharges =
  | { workAs: 'MEI' }
  | {
      workAs: 'INDIVIDUAL';
      contributionPercent: Decimal;
      /** A empresa desconta do pagamento. Sem isso, a pessoa paga sozinha, ao menos sobre o mínimo. */
      withheld: boolean;
    };

/** Quem é terceiro para um mês por ano, e ganha nos outros o que vai usar nele. */
export const WORKED_MONTHS = 11;

const ZERO = new Prisma.Decimal(0);
const CENT = new Prisma.Decimal('0.01');

/** Quanto separar em cada mês trabalhado para as férias e o 13º. */
export const reservesFor = (pay: Decimal) => ({
  // O mês parado e mais um terço, como nas férias de um empregado.
  vacation: roundMoney(pay.times(4).dividedBy(3).dividedBy(WORKED_MONTHS)),
  thirteenth: roundMoney(pay.dividedBy(WORKED_MONTHS)),
});

/** Quanto cobrar, por mês e por hora, para sobrar o ganho desejado depois de separar tudo. */
export function hourlyRate(plan: RatePlan, charges: SelfEmployedCharges, rates: SelfEmployedRates) {
  const { desiredPay, workExpenses, daysPerMonth, hoursPerDay } = plan;
  const { vacation, thirteenth } = reservesFor(desiredPay);
  const needed = desiredPay.plus(vacation).plus(thirteenth).plus(workExpenses);
  const taxes =
    charges.workAs === 'MEI'
      ? { das: monthlyDas(rates), socialSecurity: ZERO, incomeTax: ZERO }
      : { das: ZERO, ...individualTaxes(needed, charges, rates) };
  const total = needed.plus(taxes.das).plus(taxes.socialSecurity).plus(taxes.incomeTax);
  const hours = hoursPerDay.times(daysPerMonth);
  return {
    ...{ vacation, thirteenth, ...taxes, total, hours },
    daily: roundMoney(total.dividedBy(daysPerMonth)),
    hourly: roundMoney(total.dividedBy(hours)),
    payPerHour: roundMoney(desiredPay.dividedBy(hours)),
  };
}

const percentOf = (amount: Decimal, percent: Decimal) =>
  roundMoney(amount.times(percent).dividedBy(100));

/** 5% do salário mínimo e os valores fixos de quem presta serviço. */
export const monthlyDas = ({
  minimumWage,
  dasPercent,
  dasServiceAmount,
}: Pick<SelfEmployedRates, 'minimumWage' | 'dasPercent' | 'dasServiceAmount'>) =>
  percentOf(minimumWage, dasPercent).plus(dasServiceAmount);

type IndividualCharges = Extract<SelfEmployedCharges, { workAs: 'INDIVIDUAL' }>;

/** INSS e imposto de renda dependem do total, que depende deles: procura o menor total que cobre. */
function individualTaxes(needed: Decimal, charges: IndividualCharges, rates: SelfEmployedRates) {
  const covers = (gross: Decimal) => {
    const { socialSecurity, incomeTax } = taxesOn(gross, charges, rates);
    return gross.minus(socialSecurity).minus(incomeTax).gte(needed);
  };
  let low = needed;
  let high = needed.times(2).plus(rates.contributionCeiling);
  while (high.minus(low).gt(CENT)) {
    const middle = roundMoney(low.plus(high).dividedBy(2));
    if (covers(middle)) high = middle;
    else low = middle;
  }
  return taxesOn(covers(low) ? low : high, charges, rates);
}

function taxesOn(
  gross: Decimal,
  { contributionPercent, withheld }: IndividualCharges,
  rates: SelfEmployedRates,
) {
  const capped = Prisma.Decimal.min(gross, rates.contributionCeiling);
  const base = withheld ? capped : Prisma.Decimal.max(capped, rates.minimumWage);
  const socialSecurity = percentOf(base, contributionPercent);
  return { socialSecurity, incomeTax: monthlyIncomeTax(gross, socialSecurity, rates) };
}

/** Tabela do mês, com o desconto simplificado quando é melhor, e a redução da Lei 15.270/2025. */
export function monthlyIncomeTax(
  gross: Decimal,
  socialSecurity: Decimal,
  rates: SelfEmployedRates,
): Decimal {
  if (gross.lte(rates.exemptUpTo)) return ZERO;
  const base = gross.minus(Prisma.Decimal.max(socialSecurity, rates.simplifiedDiscount));
  const bracket = rates.brackets.findLast(({ above }) => base.gt(above));
  if (!bracket) return ZERO;
  const tax = percentOf(base, bracket.percent).minus(bracket.deduction);
  const reduction = gross.lte(rates.reductionUpTo)
    ? roundMoney(rates.reductionAmount.minus(gross.times(rates.reductionFactor)))
    : ZERO;
  return Prisma.Decimal.max(tax.minus(Prisma.Decimal.max(reduction, ZERO)), ZERO);
}
