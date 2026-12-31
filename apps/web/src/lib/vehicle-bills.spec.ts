import { describe, expect, it } from 'vitest';
import { installmentText, planText, upcomingInstallments } from './vehicle-bills';

const plan = { total: 48, paid: 12 };
describe('parcelas do veículo', () => {
  it('lista as que faltam, com o último dia nos meses curtos', () => {
    const left = upcomingInstallments('2027-01-31', plan);
    expect(left).toHaveLength(36);
    expect(left.slice(0, 3)).toEqual([
      { number: 13, dueDate: '2027-01-31' },
      { number: 14, dueDate: '2027-02-28' },
      { number: 15, dueDate: '2027-03-31' },
    ]);
    expect(left.at(-1)).toEqual({ number: 48, dueDate: '2029-12-31' });
  });

  it('diz em que parcela está e quando acaba', () => {
    const lastDueDate = '2029-12-31';
    expect(installmentText({ installments: { ...plan, lastDueDate } })).toBe(
      'Parcela 13 de 48, a última em 31/12/2029',
    );
    expect(installmentText({ installments: { total: 48, paid: 48, lastDueDate } })).toBe(
      'As 48 parcelas estão pagas',
    );
    expect(installmentText({ installments: null })).toBeNull();
    expect(planText('2027-01-31', '900', plan)).toMatch(
      /parcela 13 de 48, e a última vence em 31\/12\/2029\. Falta pagar R\$\s32\.400,00\.$/,
    );
    expect(planText('2027-01-31', '900', null)).toContain('sem data para acabar');
    expect(planText('', '900', plan)).toBeNull();
    expect(planText('2027-01-31', '900', { total: 12, paid: 12 })).toBeNull();
  });
});
