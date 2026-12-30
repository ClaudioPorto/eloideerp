import { expect, it } from 'vitest';
import { describeBond, formatRate, monthlyOf, parseRate } from './collaborators';
import type { Contact } from './session';

const NONE = { bond: null, commissionRate: null, rentedSpace: null };

it('lê e mostra o percentual com vírgula', () => {
  expect(formatRate('12.5')).toBe('12,5%');
  expect(['40', '40%', '12,5 %'].map(parseRate)).toEqual(['40', '40', '12.5']);
  expect(['', 'x', '12.5', '1,234'].map(parseRate)).toEqual([null, null, null, null]);
});

it('resume o vínculo', () => {
  expect(describeBond(NONE)).toBeNull();
  expect(describeBond({ ...NONE, bond: 'EMPLOYEE' })).toBe('CLT');
  expect(describeBond({ ...NONE, bond: 'EMPLOYEE', commissionRate: '5' })).toBe(
    'CLT, com comissão de 5%',
  );
  expect(describeBond({ ...NONE, bond: 'COMMISSION', commissionRate: '40' })).toBe(
    'Comissão de 40%',
  );
  expect(describeBond({ ...NONE, bond: 'SPACE_RENTAL' })).toBe('Aluga um espaço');
  expect(describeBond({ ...NONE, bond: 'SPACE_RENTAL', rentedSpace: 'Cadeira' })).toBe(
    'Aluga: Cadeira',
  );
});

it('salário sai, aluguel do espaço entra, e comissão não é valor fixo', () => {
  const bia = { ...NONE, name: 'Bia' } as Contact;
  expect(monthlyOf({ ...bia, bond: 'EMPLOYEE' })).toMatchObject({
    ...{ kind: 'EXPENSE', description: 'Salário de Bia' },
  });
  expect(monthlyOf({ ...bia, bond: 'SPACE_RENTAL', rentedSpace: 'Cadeira' })).toMatchObject({
    ...{ kind: 'INCOME', description: 'Aluguel de Cadeira, Bia' },
  });
  expect(monthlyOf({ ...bia, bond: 'COMMISSION' })).toBeNull();
  expect(monthlyOf(bia)).toBeNull();
});
