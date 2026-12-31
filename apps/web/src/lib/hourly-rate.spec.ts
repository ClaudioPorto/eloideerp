import { expect, it } from 'vitest';
import { formatHours, parseHours, rateLines, suggestedPlan } from './hourly-rate';
import type { HourlyRate } from './session';

const rate: NonNullable<HourlyRate> = {
  plan: {
    ...{ workAs: 'MEI', desiredPay: '3300.00', workExpenses: '200.00' },
    ...{ daysPerMonth: 22, hoursPerDay: '7.5' },
  },
  result: {
    ...{ vacation: '400.00', thirteenth: '300.00', das: '93.15', socialSecurity: '0.00' },
    ...{ incomeTax: '0.00', total: '4293.15', hours: '165', daily: '195.14', hourly: '26.02' },
    ...{ payPerHour: '20.00', contributionPercent: '11', withheld: true, meiDas: '93.15' },
    ...{ meiAnnualLimit: '110000.00', isAboveMeiLimit: false, tablesYear: 2026, sources: [] },
  },
};

it('mostra só os encargos de cada tipo de terceiro', () => {
  const labels = (value: typeof rate) => rateLines(value).map(([label]) => label);
  expect(labels(rate)).toEqual([
    ...['Ganho da pessoa', 'Guardar para as férias', 'Guardar para o 13º'],
    ...['Gastos do trabalho', 'Guia do MEI (DAS)'],
  ]);
  const individual = { ...rate.plan, workAs: 'INDIVIDUAL', workExpenses: '0.00' } as const;
  expect(labels({ ...rate, plan: individual }).slice(3)).toEqual([
    'INSS (11%, descontado por você)',
    'Imposto de renda',
  ]);
  const alone = { ...rate.result, withheld: false, contributionPercent: '20' };
  expect(labels({ plan: individual, result: alone })).toContain('INSS (20%)');
});

it('sugere pelo documento e pelo aluguel do espaço', () => {
  const contact = { id: 'a', name: 'Bia' };
  const rent = { kind: 'INCOME', amount: '600.00', contact } as const;
  const others = [
    { ...rent, contact: { ...contact, id: 'b' } },
    { ...rent, kind: 'EXPENSE' as const },
  ];
  expect(suggestedPlan({ id: 'a', document: '12ABC34501DE35' }, [rent, ...others])).toMatchObject({
    ...{ workAs: 'MEI', workExpenses: '600.00' },
  });
  expect(suggestedPlan({ id: 'a', document: '52998224725' }, [])).toMatchObject({
    ...{ workAs: 'INDIVIDUAL', workExpenses: '0.00' },
  });
});

it('entende horas com vírgula ou como no relógio', () => {
  expect(['8', '7,5', '7:30', '8:20', ' 6 '].map(parseHours)).toEqual([
    ...['8', '7.5', '7.5', '8.33', '6'],
  ]);
  expect(['', '7.5', '7:60', 'oito', '-1'].map(parseHours)).toEqual([null, null, null, null, null]);
  expect(formatHours('7.5')).toBe('7,5');
});
