import { expect, it } from 'vitest';
import { obligationsDueIn, type ObligationRule } from './obligation.ts';

const DAS: ObligationRule = {
  obligation: 'DAS',
  fromYear: 2024,
  dueMonth: null,
  dueDay: 20,
  movesToBusinessDay: true,
};
const DASN: ObligationRule = {
  obligation: 'DASN_SIMEI',
  fromYear: 2024,
  dueMonth: 5,
  dueDay: null,
  movesToBusinessDay: false,
};
const ALWAYS = [{ from: '2020-01-01', to: null }];

const dates = (...args: Parameters<typeof obligationsDueIn>) =>
  obligationsDueIn(...args).map(({ rule, period, dueDate }) => [rule.obligation, period, dueDate]);

it('o DAS vence no mês seguinte, e o fim de semana passa para segunda', () => {
  const list = dates(2026, [DAS], ALWAYS);
  expect(list).toHaveLength(12);
  expect(list[0]).toEqual(['DAS', '2025-12-01', '2026-01-20']);
  // 20/06/2026 é sábado, e 20/09/2026, domingo.
  expect(list[5]).toEqual(['DAS', '2026-05-01', '2026-06-22']);
  expect(list[8]).toEqual(['DAS', '2026-08-01', '2026-09-21']);
  expect(list[11]).toEqual(['DAS', '2026-11-01', '2026-12-21']);
});

it('a declaração vence no último dia de maio, mesmo no domingo', () => {
  expect(dates(2026, [DASN], ALWAYS)).toEqual([['DASN_SIMEI', '2025-01-01', '2026-05-31']]);
});

it('põe as duas na ordem do vencimento', () => {
  const list = dates(2026, [DASN, DAS], ALWAYS).map(([obligation]) => obligation);
  expect(list.indexOf('DASN_SIMEI')).toBe(5);
});

it('conta só os meses e os anos em que a empresa foi MEI', () => {
  const periods = [{ from: '2025-03-31', to: '2025-06-01' }];
  expect(dates(2025, [DAS, DASN], periods)).toEqual([
    ['DAS', '2025-03-01', '2025-04-21'],
    ['DAS', '2025-04-01', '2025-05-20'],
    ['DAS', '2025-05-01', '2025-06-20'],
  ]);
  // Quem saiu do MEI em 2025 ainda entrega a declaração em 2026.
  expect(dates(2026, [DAS, DASN], periods)).toEqual([['DASN_SIMEI', '2025-01-01', '2026-05-31']]);
  expect(dates(2027, [DAS, DASN], periods)).toEqual([]);
});

it('usa a regra do ano do período, e nenhuma antes da primeira', () => {
  const changed = { ...DAS, fromYear: 2026, dueDay: 25 };
  const list = dates(2026, [changed, DAS], ALWAYS);
  expect(list[0]).toEqual(['DAS', '2025-12-01', '2026-01-20']);
  expect(list[1]).toEqual(['DAS', '2026-01-01', '2026-02-25']);
  expect(dates(2024, [DAS, DASN], ALWAYS)).toHaveLength(11);
  expect(dates(2023, [DAS, DASN], ALWAYS)).toEqual([]);
});
