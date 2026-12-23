import { expect, it } from 'vitest';
import { formatCnpj } from './cnpj';

it.each([
  ['12ABC34501DE35', '12.ABC.345/01DE-35'],
  ['11222333000181', '11.222.333/0001-81'],
])('apresenta %s como %s', (cnpj, expected) => {
  expect(formatCnpj(cnpj)).toBe(expected);
});
