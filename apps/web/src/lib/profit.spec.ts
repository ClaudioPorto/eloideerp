import { describe, expect, it } from 'vitest';
import {
  formatHours,
  formatPercent,
  parseHours,
  parsePercent,
  profitPercentOf,
  shareOfPrice,
} from './profit';

describe('lucro desejado', () => {
  it.each([
    ['30', '30'],
    [' 12,5 % ', '12.5'],
    ['1000', '1000'],
    ['1000,01', null],
    ['12.5', null],
    ['-5', null],
    ['', null],
  ])('lê o percentual %j', (typed, expected) => {
    expect(parsePercent(typed)).toBe(expected);
  });

  it.each([
    ['8', '8'],
    ['7,5', '7.5'],
    ['24', '24'],
    ['24,5', null],
    ['0', null],
    ['oito', null],
  ])('lê as horas %j', (typed, expected) => {
    expect(parseHours(typed)).toBe(expected);
  });

  it('mostra como se escreve', () => {
    expect(formatPercent('12.5')).toBe('12,5%');
    expect(formatHours('7.5')).toBe('7,5 horas');
    expect(formatHours('1')).toBe('1 hora');
  });

  it('separa o lucro sobre o custo do lucro no preço', () => {
    expect(profitPercentOf('1.30', '1')).toBe('30.0');
    expect(profitPercentOf('0.80', '1')).toBe('-20.0');
    expect(profitPercentOf('1.30', '0')).toBeNull();
    expect(shareOfPrice('0.3', '1.3')).toBe('23.1');
  });
});
