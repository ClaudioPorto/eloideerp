import { expect, it } from 'vitest';
import { fromDbDate, toDbDate, todayInBrazil } from './civil-date.ts';

it('usa o dia de Brasília, e não o de UTC', () => {
  expect(todayInBrazil(new Date('2027-01-01T02:59:00Z'))).toBe('2026-12-31');
  expect(todayInBrazil(new Date('2027-01-01T03:00:00Z'))).toBe('2027-01-01');
});

it('a conversão para o banco preserva o dia', () => {
  expect(fromDbDate(toDbDate('2028-02-29'))).toBe('2028-02-29');
});
