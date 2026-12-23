import { expect, it } from 'vitest';
import { describePeriod, describeTaxRegime } from './profile';

it('descreve o período em aberto e o encerrado, sem mudar o dia', () => {
  expect(describePeriod({ validFrom: '2025-01-01', validTo: null })).toBe('Desde 01/01/2025');
  expect(describePeriod({ validFrom: '2024-03-15', validTo: '2025-01-01' })).toBe(
    'De 15/03/2024 até antes de 01/01/2025',
  );
});

it('informa a forma de recolhimento só quando houver', () => {
  expect(describeTaxRegime({ taxRegime: 'SIMPLES_NACIONAL', taxMethod: 'SIMEI' })).toBe(
    'Simples Nacional (SIMEI)',
  );
  expect(describeTaxRegime({ taxRegime: 'LUCRO_REAL', taxMethod: null })).toBe('Lucro real');
});
