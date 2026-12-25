import { expect, it } from 'vitest';
import { openAmounts } from './open-amounts';

it('soma o que está em aberto por cadastro, sem perder centavos', () => {
  const maria = { id: 'm', name: 'Maria' };
  const ana = { id: 'a', name: 'Ana' };
  const totals = openAmounts([
    { kind: 'INCOME', openAmount: '0.10', contact: maria, card: null },
    { kind: 'INCOME', openAmount: '9999999999999.89', contact: maria, card: null },
    { kind: 'EXPENSE', openAmount: '0.05', contact: maria, card: null },
    { kind: 'EXPENSE', openAmount: '20.00', contact: ana, card: null },
    { kind: 'EXPENSE', openAmount: '8.00', contact: ana, card: { id: 'c', name: 'Azul' } },
    { kind: 'INCOME', openAmount: '7.00', contact: null, card: null },
  ]);
  expect([...totals]).toEqual([
    ['m', { receivable: '9999999999999.99', payable: '0.05' }],
    ['a', { receivable: '0.00', payable: '20.00' }],
  ]);
});
