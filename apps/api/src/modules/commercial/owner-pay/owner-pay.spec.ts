import { expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import { hasDasIn, monthAfter, nextPayDate, reservesToAdd } from './owner-pay.ts';

const money = (value: string) => new Prisma.Decimal(value);

it.each([
  ['2027-01', 5, '2027-01-05', '2027-01-05'],
  ['2027-01', 5, '2027-01-06', '2027-02-05'],
  ['2026-12', 10, '2026-12-31', '2027-01-10'],
  // Um mês já pago não volta, mesmo com o dia ainda por vir.
  ['2027-02', 10, '2027-01-03', '2027-02-10'],
  // Um mês antigo não cria pagamento no passado.
  ['2026-10', 28, '2027-01-03', '2027-01-28'],
])('a partir de %s, no dia %i, visto em %s: %s', (month, day, today, expected) => {
  expect(nextPayDate(month, day, today)).toBe(expected);
});

it('o mês seguinte vira o ano', () => {
  expect(monthAfter('2026-12-05')).toBe('2027-01');
});

it('guarda até completar um 13º e umas férias; o DAS sempre', () => {
  const add = (saved: Parameters<typeof reservesToAdd>[2], das: string | null = '87') =>
    reservesToAdd(money('3000'), das === null ? null : money(das), saved).map(([kind, amount]) => [
      kind,
      amount.toFixed(2),
    ]);
  expect(add({})).toEqual([
    ['THIRTEENTH', '272.73'],
    ['VACATION', '363.64'],
    ['DAS', '87.00'],
  ]);
  expect(add({ THIRTEENTH: money('2900'), VACATION: money('4000'), DAS: money('500') })).toEqual([
    ['THIRTEENTH', '100.00'],
    ['DAS', '87.00'],
  ]);
  // O salário diminuiu: o que já foi guardado fica, e nada mais entra.
  expect(add({ THIRTEENTH: money('3500'), VACATION: money('4000') }, null)).toEqual([]);
});

it('reconhece o DAS entre as contas do mês', () => {
  expect(hasDasIn([{ description: 'Guia do das' }])).toBe(true);
  expect(hasDasIn([{ description: 'Plano Dasa' }])).toBe(false);
});
