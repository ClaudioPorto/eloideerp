import { expect, it } from 'vitest';
import { countByKind, openByMonth } from './due';

it('conta o que é a receber e o que é a pagar', () => {
  const [income, expense] = [{ kind: 'INCOME' }, { kind: 'EXPENSE' }] as const;
  expect(countByKind([income, expense, expense])).toBe('1 a receber e 2 a pagar');
  expect(countByKind([expense])).toBe('1 a pagar');
  expect(countByKind([])).toBeUndefined();
});

it('soma por mês de vencimento, na virada do ano e sem os de fora do período', () => {
  const items = [
    { kind: 'INCOME', dueDate: '2026-11-30', openAmount: '900.00' },
    { kind: 'INCOME', dueDate: '2026-12-01', openAmount: '0.10' },
    { kind: 'INCOME', dueDate: '2026-12-31', openAmount: '0.20' },
    { kind: 'EXPENSE', dueDate: '2027-01-05', openAmount: '40.00' },
    { kind: 'EXPENSE', dueDate: '2027-02-01', openAmount: '900.00' },
  ] as const;
  expect(openByMonth([...items], '2026-12', 2)).toEqual([
    { month: '2026-12', income: '0.30', expense: '0.00' },
    { month: '2027-01', income: '0.00', expense: '40.00' },
  ]);
});
