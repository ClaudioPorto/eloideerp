import { expect, it } from 'vitest';
import { enabledFeatures, formatCnae, isEnabled } from './features';
import type { Feature } from './session';

const company = (...enabled: Feature[]) => ({
  features: (['VEHICLES', 'DRIVER_SHIFTS', 'APPOINTMENTS', 'STOCK'] as const).map((feature) => ({
    feature,
    enabled: enabled.includes(feature),
    suggested: true,
  })),
});

it('diz o que aparece para uma empresa e para todas', () => {
  expect(isEnabled(company('STOCK'), 'STOCK')).toBe(true);
  expect(isEnabled(company('STOCK'), 'VEHICLES')).toBe(false);
  expect(enabledFeatures([company('STOCK'), company('VEHICLES')])).toEqual(['VEHICLES', 'STOCK']);
  expect(enabledFeatures([])).toEqual([]);
});

it('apresenta o CNAE com pontuação', () => {
  expect(formatCnae('9602501')).toBe('9602-5/01');
});
