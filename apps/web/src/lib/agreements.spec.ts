import { describe, expect, it } from 'vitest';
import {
  agreementCode,
  agreementNotices,
  hasWarranty,
  situationOf,
  untilText,
  yearAfter,
} from './agreements';
import type { Agreement } from './session';

const TODAY = '2026-12-28';

const agreement = (data: Partial<Agreement> = {}): Agreement => ({
  id: 'contrato',
  number: 7,
  party: 'CUSTOMER',
  contact: { id: 'ana', name: 'Ana' },
  kind: 'MAINTENANCE',
  description: 'Manutenção',
  startDate: '2026-01-10',
  endDate: null,
  warrantyUntil: null,
  amount: null,
  billing: null,
  notes: null,
  ended: false,
  ...data,
});

describe('situação', () => {
  it.each([
    [{}, 'ativo'],
    [{ endDate: '2027-01-28' }, 'ativo'],
    [{ endDate: '2027-01-27' }, 'vencendo'],
    [{ endDate: TODAY }, 'vencendo'],
    [{ endDate: '2026-12-27' }, 'vencido'],
    [{ endDate: '2026-12-27', ended: true }, 'encerrado'],
    [{ startDate: '2026-12-29', endDate: '2027-01-10' }, 'futuro'],
    // Só garantia: vence com ela.
    [{ kind: 'WARRANTY', warrantyUntil: '2026-12-27' }, 'vencido'],
    // Garantia de um serviço não muda o prazo do contrato.
    [{ warrantyUntil: '2026-12-27' }, 'ativo'],
  ] as [Partial<Agreement>, string][])('%o: %s', (data, situation) => {
    expect(situationOf(agreement(data), TODAY)).toBe(situation);
  });
});

it('a garantia continua depois de encerrado o contrato, mas não quando é só ela', () => {
  const data = { warrantyUntil: TODAY, ended: true };
  expect(hasWarranty(agreement(data), TODAY)).toBe(true);
  expect(hasWarranty(agreement({ ...data, kind: 'WARRANTY' }), TODAY)).toBe(false);
  expect(hasWarranty(agreement({ warrantyUntil: '2026-12-27' }), TODAY)).toBe(false);
  expect(hasWarranty(agreement(), TODAY)).toBe(false);
});

it('avisa os vencidos e os que vencem em 30 dias, o mais urgente primeiro', () => {
  const notices = agreementNotices(
    [
      agreement({ number: 1, endDate: '2027-01-27' }),
      agreement({ number: 2, endDate: '2026-12-01' }),
      agreement({ number: 3, endDate: '2026-12-01', ended: true }),
      agreement({ number: 4, endDate: '2027-01-28' }),
      agreement({ number: 5 }),
    ],
    TODAY,
  );
  expect(notices.map(({ title, text, href }) => [title, text, href])).toEqual([
    ['Manutenção, Ana', 'Venceu em 01/12/2026.', '/contratos?busca=CT-0002'],
    ['Manutenção, Ana', 'Vence em 27/01/2027.', '/contratos?busca=CT-0001'],
  ]);
});

it('escreve o código e quanto falta', () => {
  expect(agreementCode({ number: 7 })).toBe('CT-0007');
  expect(untilText('2027-01-09', TODAY)).toBe('Em 12 dias');
  expect(untilText('2026-12-29', TODAY)).toBe('Em 1 dia');
  expect(untilText(TODAY, TODAY)).toBe('Hoje');
  expect(untilText('2026-12-25', TODAY)).toBe('Há 3 dias');
});

it('sugere um ano a mais', () => {
  expect(yearAfter('2026-12-28')).toBe('2027-12-28');
  expect(yearAfter('2028-02-29')).toBe('2029-02-28');
});
