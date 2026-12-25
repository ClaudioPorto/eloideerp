import { expect, it } from 'vitest';
import { formatCnpj, formatDocument, formatPhone } from './document';

it.each([
  ['12ABC34501DE35', '12.ABC.345/01DE-35'],
  ['11222333000181', '11.222.333/0001-81'],
])('apresenta %s como %s', (cnpj, expected) => {
  expect(formatCnpj(cnpj)).toBe(expected);
  expect(formatDocument(cnpj)).toBe(expected);
});

it('apresenta o CPF e o telefone', () => {
  expect(formatDocument('52998224725')).toBe('529.982.247-25');
  expect(formatPhone('11987654321')).toBe('(11) 98765-4321');
  expect(formatPhone('1133334444')).toBe('(11) 3333-4444');
});
