import { expect, it } from 'vitest';
import { describeProfile } from './profile';

it.each([
  ['MEI', 'MEI desde 01/01/2025'],
  ['ME', 'Microempresa (ME) desde 01/01/2025'],
] as const)('descreve o perfil %s', (framework, expected) => {
  expect(describeProfile({ framework, validFrom: '2025-01-01' })).toBe(expected);
});
