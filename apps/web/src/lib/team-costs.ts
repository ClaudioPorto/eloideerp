import { formatDate } from './dates';
import { formatReais, sumAmounts, toCents } from './money';
import type { CollaboratorCost, TeamCosts } from './session';

/** A conta de um empregado, linha por linha. As que não se aplicam ficam de fora. */
export function costLines(
  cost: CollaboratorCost,
  { regime, rule }: Pick<TeamCosts, 'regime' | 'rule'>,
): [label: string, value: string][] {
  const isEmployee = cost.bond === 'EMPLOYEE';
  return [
    ...(isEmployee ? [['Salário', cost.salary] as const] : []),
    ...(!isEmployee || Number(cost.commission) > 0
      ? [['Comissão dos últimos 30 dias', cost.commission] as const]
      : []),
    ...(isEmployee
      ? ([
          ['13º salário, por mês', cost.thirteenth],
          ['Adicional de férias (1/3), por mês', cost.vacationBonus],
          [`FGTS (${rule.fgtsPercent}%)`, cost.fgts],
          ...(regime === 'MEI'
            ? [[`INSS da empresa (${rule.employerPercent}%)`, cost.socialSecurity] as const]
            : []),
        ] as const)
      : []),
  ].map(([label, value]) => [label, formatReais(value)]);
}

export const teamTotal = ({ items }: Pick<TeamCosts, 'items'>): string =>
  sumAmounts(items.map(({ total }) => total));

const isBelow = (amount: string, limit: string) => toCents(amount) < toCents(limit);

/** O que conferir no salário de um empregado. */
export function salaryWarnings(
  { bond, salary, commission }: CollaboratorCost,
  { regime, rule, next }: Pick<TeamCosts, 'regime' | 'rule' | 'next'>,
): string[] {
  if (bond !== 'EMPLOYEE' || Number(salary) === 0) return [];
  const isLow = isBelow(salary, rule.minimumWage);
  const isAbove = isBelow(rule.minimumWage, salary) || Number(commission) > 0;
  return [
    ...(isLow
      ? [
          `O salário está abaixo do mínimo, de ${formatReais(rule.minimumWage)}. Isso só vale para quem trabalha menos horas.`,
        ]
      : []),
    ...(!isLow && next && isBelow(salary, next.minimumWage)
      ? [
          `A partir de ${formatDate(next.from)}, o salário mínimo passa a ${formatReais(next.minimumWage)}. Atualize o salário.`,
        ]
      : []),
    ...(regime === 'MEI' && isAbove
      ? [
          'O empregado do MEI só pode receber um salário mínimo ou o piso da categoria. Confira com o seu contador.',
        ]
      : []),
  ];
}

/** `null` se a empresa não é MEI ou está dentro do limite de empregados. */
export function employeesWarning({
  employees,
  maxEmployees,
}: Pick<TeamCosts, 'employees' | 'maxEmployees'>): string | null {
  if (maxEmployees === null || employees <= maxEmployees) return null;
  const limit = maxEmployees === 1 ? '1 empregado' : `${maxEmployees} empregados`;
  return `O MEI pode ter até ${limit}, e há ${employees} colaboradores CLT ativos. Confira com o seu contador.`;
}
