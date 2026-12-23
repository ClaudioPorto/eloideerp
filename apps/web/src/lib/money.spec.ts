import { expect, it } from 'vitest';
import { formatReais, parseReais } from './money';

it.each([
  ['1.234,56', '1234.56'],
  ['1234,5', '1234.5'],
  ['R$ 50', '50'],
  ['-R$ 1.000', '-1000'],
  ['0', '0'],
])('lê %s', (typed, expected) => {
  expect(parseReais(typed)).toBe(expected);
});

it.each(['', '10.50', '1,234.56', '1,505', 'dez', '--1'])('não adivinha %j', (typed) => {
  expect(parseReais(typed)).toBeNull();
});

it('formata em reais sem perder centavos', () => {
  // O Intl usa espaço fixo depois de "R$".
  const format = (value: string) => formatReais(value).replace(/\u00a0/g, ' ');
  expect(format('9999999999999.99')).toBe('R$ 9.999.999.999.999,99');
  expect(format('-50.50')).toBe('-R$ 50,50');
});
