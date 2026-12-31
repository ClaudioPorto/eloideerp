import { expect, it } from 'vitest';
import { contractTerm, trialNotice } from './contract';

const validFrom = '2026-12-24T12:00:00.000Z';

it('mostra o último dia que vale, e não o dia em que o prazo já acabou', () => {
  const end = '2028-01-01T03:00:00.000Z';
  expect(contractTerm({ contract: { validFrom, validTo: end }, trialEndsAt: null })).toBe(
    'Vale até 31/12/2027, inclusive.',
  );
  expect(contractTerm({ contract: null, trialEndsAt: end })).toBe(
    'Teste grátis até 31/12/2027, inclusive.',
  );
});

it('distingue contrato sem prazo de acesso inicial', () => {
  const contract = { validFrom, validTo: null };
  expect(contractTerm({ contract, trialEndsAt: null })).toBe('Sem prazo para acabar.');
  expect(contractTerm({ contract: null, trialEndsAt: null })).toBe(
    'Acesso inicial, sem contrato e sem prazo.',
  );
});

it('avisa do fim do teste só nos últimos 15 dias', () => {
  const end = '2027-04-01T03:00:00.000Z';
  expect(trialNotice(null, '2027-03-31')).toBeNull();
  expect(trialNotice(end, '2027-03-15')).toBeNull();
  expect(trialNotice(end, '2027-03-16')).toBe('Seu teste grátis acaba em 15 dias, em 31/03/2027.');
  expect(trialNotice(end, '2027-03-30')).toBe('Seu teste grátis acaba em 1 dia, em 31/03/2027.');
  expect(trialNotice(end, '2027-03-31')).toBe('Hoje é o último dia do seu teste grátis.');
});
