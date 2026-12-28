import { expect, it } from 'vitest';
import {
  fromDbDate,
  monthInstants,
  monthRange,
  monthsOf,
  toDbDate,
  todayInBrazil,
} from './civil-date.ts';

it('usa o dia de Brasília, e não o de UTC', () => {
  expect(todayInBrazil(new Date('2027-01-01T02:59:00Z'))).toBe('2026-12-31');
  expect(todayInBrazil(new Date('2027-01-01T03:00:00Z'))).toBe('2027-01-01');
});

it('a conversão para o banco preserva o dia', () => {
  expect(fromDbDate(toDbDate('2028-02-29'))).toBe('2028-02-29');
});

it('o mês vai até antes do primeiro dia do seguinte, inclusive na virada do ano', () => {
  expect(monthRange('2028-02')).toEqual({
    gte: toDbDate('2028-02-01'),
    lt: toDbDate('2028-03-01'),
  });
  expect(monthRange('2026-12')).toEqual({
    gte: toDbDate('2026-12-01'),
    lt: toDbDate('2027-01-01'),
  });
});

it('o período traz todos os meses, com o primeiro e o último', () => {
  expect(monthsOf({ from: '2026-11', to: '2027-01' })).toEqual(['2026-11', '2026-12', '2027-01']);
  expect(monthsOf({ from: '2026-11', to: '2026-11' })).toEqual(['2026-11']);
});

it('os instantes do mês seguem o dia de Brasília', () => {
  const { gte, lt } = monthInstants('2026-12');
  expect(gte.toISOString()).toBe('2026-12-01T03:00:00.000Z');
  expect(todayInBrazil(new Date(lt.getTime() - 1))).toBe('2026-12-31');
  expect(todayInBrazil(lt)).toBe('2027-01-01');
});
