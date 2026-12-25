import { describe, expect, it } from 'vitest';
import { foldInvoices, foldPayments, invoiceChoices, invoiceDueDate } from './invoices';
import type { Entry, Title } from './session';

describe('fatura da compra', () => {
  // As mesmas datas são testadas no app.
  it.each([
    ['2026-12-24', 25, 5, '2027-01-05'],
    ['2026-12-25', 25, 5, '2027-02-05'],
    ['2026-12-02', 3, 10, '2026-12-10'],
    ['2026-12-03', 3, 10, '2027-01-10'],
    ['2027-02-27', 31, 10, '2027-03-10'],
    ['2027-02-28', 31, 10, '2027-04-10'],
    ['2027-01-20', 20, 31, '2027-02-28'],
  ])('compra em %s, fecha dia %i e vence dia %i', (date, closingDay, dueDay, expected) => {
    expect(invoiceDueDate(date, { closingDay, dueDay })).toBe(expected);
  });

  it('oferece a anterior e a seguinte, no dia certo de cada mês', () => {
    expect(invoiceChoices('2027-01-20', { closingDay: 20, dueDay: 31 })).toEqual({
      expected: '2027-02-28',
      choices: ['2027-01-31', '2027-02-28', '2027-03-31'],
    });
  });
});

const card = { id: 'c', name: 'Azul' };
const title = (data: Partial<Title>) =>
  ({ id: 't', status: 'OPEN', dueDate: '2027-01-05', card, ...data }) as Title;

it('junta as compras de cada fatura e deixa as canceladas de fora', () => {
  const other = title({ id: 'x', card: null });
  const items = foldInvoices([
    title({ amount: '10.10', openAmount: '10.10' }),
    other,
    title({ amount: '0.20', openAmount: '0.20' }),
    title({ amount: '5.00', openAmount: '0.00', status: 'CANCELLED' }),
    title({ amount: '7.00', openAmount: '7.00', dueDate: '2027-02-05' }),
  ]);
  expect(items).toMatchObject([
    { id: 'c:2027-01-05', description: 'Fatura Azul', amount: '10.30', openAmount: '10.30' },
    { id: 'x' },
    { id: 'c:2027-02-05', amount: '7.00' },
  ]);
});

it('mostra a fatura paga como uma saída só', () => {
  const entry = (data: Partial<Entry>) =>
    ({ id: 'e', kind: 'EXPENSE', invoicePayment: null, ...data }) as Entry;
  const invoicePayment = { id: 'p', dueDate: '2027-01-05', card };
  expect(
    foldPayments([
      entry({ amount: '1.05', invoicePayment }),
      entry({ amount: '3.00' }),
      entry({ amount: '2.00', invoicePayment }),
    ]),
  ).toMatchObject([
    { id: 'p', amount: '3.05', description: 'Fatura Azul', purchases: [{}, {}] },
    { id: 'e', amount: '3.00' },
  ]);
});
