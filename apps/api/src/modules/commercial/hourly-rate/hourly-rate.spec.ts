import { expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import {
  hourlyRate,
  monthlyIncomeTax,
  type SelfEmployedCharges,
  type SelfEmployedRates,
} from './hourly-rate.ts';

const d = (value: string) => new Prisma.Decimal(value);
const rates: SelfEmployedRates = {
  ...{ minimumWage: d('1743'), dasPercent: d('5'), dasServiceAmount: d('6') },
  ...{ contributionCeiling: d('8475.55'), simplifiedDiscount: d('607.20') },
  ...{ exemptUpTo: d('5000'), reductionUpTo: d('7350') },
  ...{ reductionAmount: d('978.62'), reductionFactor: d('0.133145') },
  brackets: [
    ['0', '0', '0'],
    ['2428.80', '7.5', '182.16'],
    ['2826.65', '15', '394.16'],
    ['3751.05', '22.5', '675.49'],
    ['4664.68', '27.5', '908.73'],
  ].map(([above, percent, deduction]) => ({
    ...{ above: d(above!), percent: d(percent!), deduction: d(deduction!) },
  })),
};
const calculate = (desiredPay: string, charges: SelfEmployedCharges, workExpenses = '0') => {
  const plan = { desiredPay: d(desiredPay), workExpenses: d(workExpenses) };
  const result = hourlyRate({ ...plan, daysPerMonth: 22, hoursPerDay: d('8') }, charges, rates);
  return Object.fromEntries(
    Object.entries(result).map(([key, value]) => [key, value.toFixed(2)]),
  ) as Record<keyof typeof result, string>;
};
const withheld: SelfEmployedCharges = {
  workAs: 'INDIVIDUAL',
  contributionPercent: d('11'),
  withheld: true,
};
const alone: SelfEmployedCharges = {
  ...withheld,
  contributionPercent: d('20'),
  withheld: false,
};

it('MEI: DAS fixo, férias e 13º em 11 meses', () => {
  expect(calculate('3300', { workAs: 'MEI' }, '200')).toEqual({
    ...{ vacation: '400.00', thirteenth: '300.00', das: '93.15' },
    ...{ socialSecurity: '0.00', incomeTax: '0.00', total: '4293.15', hours: '176.00' },
    ...{ daily: '195.14', hourly: '24.39', payPerHour: '18.75' },
  });
});

it('com CPF, o INSS incide sobre o total cobrado', () => {
  // 4.000 é o que sobra de 4.494,38 depois de 11%.
  expect(calculate('3300', withheld)).toMatchObject({
    ...{ das: '0.00', socialSecurity: '494.38', incomeTax: '0.00', total: '4494.38' },
  });
  expect(calculate('3300', alone)).toMatchObject({ socialSecurity: '1000.00', total: '5000.00' });
});

it('por conta própria, o INSS é no mínimo sobre o salário mínimo e no máximo sobre o teto', () => {
  expect(calculate('330', alone).socialSecurity).toBe('348.60');
  expect(calculate('330', withheld).socialSecurity).toBe('49.44');
  expect(calculate('20000', withheld).socialSecurity).toBe('932.31');
});

it.each(['3300', '4123.45', '5200', '9000', '20000'])(
  'o que sobra do total cobre o ganho desejado de %s',
  (pay) => {
    for (const charges of [withheld, alone]) {
      const { total, socialSecurity, incomeTax, vacation, thirteenth } = calculate(pay, charges);
      expect(monthlyIncomeTax(d(total), d(socialSecurity), rates).minus(incomeTax).abs()).toEqual(
        expect.toSatisfy((difference: Prisma.Decimal) => difference.lte('0.01')),
      );
      expect(d(total).minus(socialSecurity).minus(incomeTax).toFixed(2)).toBe(
        d(pay).plus(vacation).plus(thirteenth).toFixed(2),
      );
    }
  },
);

it.each([
  ['5000', '550', '0.00'],
  // 27,5% de 5.340 menos 908,73, menos a redução de 179,75.
  ['6000', '660', '380.02'],
  ['7350', '808.50', '890.18'],
  ['10000', '932.31', '1584.88'],
])('imposto de renda de %s', (gross, socialSecurity, expected) => {
  expect(monthlyIncomeTax(d(gross), d(socialSecurity), rates).toFixed(2)).toBe(expected);
});
