import { expect, it } from 'vitest';
import { parseCnpj } from './cnpj.ts';

it.each([
  ['exemplo oficial com letras', '12.ABC.345/01DE-35', '12ABC34501DE35'],
  ['letras minúsculas e espaços', ' 12abc34501de35 ', '12ABC34501DE35'],
  ['numérico', '11.222.333/0001-81', '11222333000181'],
])('aceita %s', (_name, input, expected) => {
  expect(parseCnpj(input)).toBe(expected);
});

it.each([
  ['primeiro dígito errado', '11222333000191'],
  ['segundo dígito errado', '12ABC34501DE36'],
  ['letra nos dígitos verificadores', '12ABC34501DE3A'],
  ['curto', '1122233300018'],
  ['longo', '112223330001811'],
  ['repetido', '00000000000000'],
  ['caractere estranho', '11222333000181;'],
  ['vazio', ''],
])('recusa %s', (_name, input) => {
  expect(parseCnpj(input)).toBeNull();
});
