import { expect, it } from 'vitest';
import type { CollaboratorCost, TeamCosts } from './session';
import { costLines, employeesWarning, salaryWarnings, teamTotal } from './team-costs';

const costs: TeamCosts = {
  ...{ regime: 'MEI', employees: 1, maxEmployees: 1, next: null, items: [] },
  rule: {
    ...{ minimumWage: '1621.00', fgtsPercent: '8', employerPercent: '3' },
    ...{ legalBasis: 'Lei', sourceName: 'Fonte', sourceUrl: 'https://example.com' },
  },
};
const next = { from: '2027-01-01', minimumWage: '1743.00' };
const employee: CollaboratorCost = {
  ...{ collaboratorId: 'a', bond: 'EMPLOYEE', salary: '1621.00', commission: '0.00' },
  ...{ thirteenth: '135.08', vacationBonus: '45.03', fgts: '144.09', socialSecurity: '54.03' },
  total: '1999.23',
};
const third: CollaboratorCost = {
  ...{ collaboratorId: 'b', bond: 'COMMISSION', salary: '0.00', commission: '72.00' },
  ...{ thirteenth: '0.00', vacationBonus: '0.00', fgts: '0.00', socialSecurity: '0.00' },
  total: '72.00',
};
const labels = (cost: CollaboratorCost, regime: TeamCosts['regime'] = 'MEI') =>
  costLines(cost, { ...costs, regime }).map(([label]) => label);

it('mostra só as linhas que se aplicam', () => {
  expect(labels(employee)).toEqual([
    'Salário',
    '13º salário, por mês',
    'Adicional de férias (1/3), por mês',
    'FGTS (8%)',
    'INSS da empresa (3%)',
  ]);
  expect(labels({ ...employee, commission: '10.00' }, 'SIMPLES')).toEqual([
    'Salário',
    'Comissão dos últimos 30 dias',
    '13º salário, por mês',
    'Adicional de férias (1/3), por mês',
    'FGTS (8%)',
  ]);
  expect(labels({ ...third, commission: '0.00' })).toEqual(['Comissão dos últimos 30 dias']);
});

it('soma a equipe', () => {
  expect(teamTotal({ items: [employee, third] })).toBe('2071.23');
  expect(teamTotal({ items: [] })).toBe('0.00');
});

it('avisa sobre o salário mínimo e o limite do MEI', () => {
  expect(salaryWarnings(employee, costs)).toEqual([]);
  expect(salaryWarnings(employee, { ...costs, next })).toEqual([
    expect.stringMatching(/01\/01\/2027.*1\.743,00/),
  ]);
  expect(salaryWarnings({ ...employee, salary: '900.00' }, { ...costs, next })).toEqual([
    expect.stringContaining('abaixo do mínimo'),
  ]);
  const above = { ...employee, salary: '1800.00' };
  expect(salaryWarnings(above, costs)).toEqual([expect.stringContaining('piso da categoria')]);
  expect(salaryWarnings({ ...employee, commission: '10.00' }, costs)).toHaveLength(1);
  expect(salaryWarnings(above, { ...costs, regime: 'SIMPLES' })).toEqual([]);
  expect(salaryWarnings({ ...employee, salary: '0.00' }, costs)).toEqual([]);
  expect(salaryWarnings(third, costs)).toEqual([]);
});

it('avisa quando o MEI passa do número de empregados', () => {
  expect(employeesWarning(costs)).toBeNull();
  expect(employeesWarning({ employees: 5, maxEmployees: null })).toBeNull();
  expect(employeesWarning({ employees: 2, maxEmployees: 1 })).toContain('até 1 empregado,');
  expect(employeesWarning({ employees: 3, maxEmployees: 2 })).toContain('até 2 empregados,');
});
