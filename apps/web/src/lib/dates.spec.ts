import { expect, it } from 'vitest';
import { addDays, addMonths, formatMonth, isMonth, isYear, todayInBrazil } from './dates';

it('usa o dia de Brasília, e não o de UTC', () => {
  expect(todayInBrazil(new Date('2027-01-01T02:59:00Z'))).toBe('2026-12-31');
});

it('navega entre meses na virada do ano', () => {
  expect(addMonths('2026-12', 1)).toBe('2027-01');
  expect(addMonths('2026-01', -1)).toBe('2025-12');
});

it('escreve o mês por extenso', () => {
  expect(formatMonth('2026-12')).toBe('dezembro de 2026');
});

it.each(['2026-13', '1999-12', '2026-1', '', undefined, ['2026-12']])('%j não é mês', (value) => {
  expect(isMonth(value)).toBe(false);
});

it('aceita ano de 2000 a 2099', () => {
  expect(['2000', '2099', '1999', '26', '', undefined].map(isYear)).toEqual([
    ...[true, true],
    ...[false, false, false, false],
  ]);
});

it('soma dias na virada do mês e do ano', () => {
  expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
  expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
});
