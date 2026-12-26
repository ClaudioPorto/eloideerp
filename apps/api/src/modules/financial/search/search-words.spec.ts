import { expect, it } from 'vitest';
import { searchWords } from './search-words.ts';

it('separa as palavras e tira acento e maiúscula', () => {
  expect(searchWords('  Pão  de AÇÚCAR ')).toEqual(['pao', 'de', 'acucar']);
});

it('tira só o ponto de milhar', () => {
  expect(searchWords('1.250,00 12.345.678 1.5 nota.1')).toEqual([
    '1250,00',
    '12345678',
    '1.5',
    'nota.1',
  ]);
});
