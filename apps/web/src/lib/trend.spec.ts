import { expect, it } from 'vitest';
import { trendOf } from './trend';

it('diz quanto mudou e se é bom', () => {
  expect(trendOf('112.80', '100.00')).toEqual({ direction: 'up', text: '+12,8%', isGood: true });
  expect(trendOf('90', '100')).toEqual({ direction: 'down', text: '-10%', isGood: false });
  // Gastar mais não é bom.
  expect(trendOf('112.80', '100.00', 'down')).toMatchObject({ direction: 'up', isGood: false });
  expect(trendOf('5', '5')).toEqual({ direction: 'same', text: '0%', isGood: null });
  expect(trendOf(6, 5, null)).toMatchObject({ isGood: null });
});

it('não compara com nada nem com prejuízo', () => {
  expect(trendOf('10', undefined)).toBeUndefined();
  expect(trendOf('10', '0.00')).toBeUndefined();
  expect(trendOf('10', '-5.00')).toBeUndefined();
});
