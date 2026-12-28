import { expect, it } from 'vitest';
import { lastMonths, monthView, yearView } from './period';

it('compara o mês com o anterior, também na virada do ano', () => {
  expect(monthView('2027-01')).toMatchObject({
    from: '2027-01',
    to: '2027-01',
    previous: { from: '2026-12', to: '2026-12' },
  });
});

it('compara o ano corrente só com os mesmos meses do anterior', () => {
  expect(yearView(2026, '2026-05-20')).toMatchObject({
    to: '2026-05',
    title: '2026, até agora',
    previous: { from: '2025-01', to: '2025-05' },
    previousLabel: 'mesmos meses de 2025',
  });
  expect(yearView(2025, '2026-05-20')).toMatchObject({
    to: '2025-12',
    title: '2025',
    previousLabel: 'ano anterior',
  });
});

it('lista os últimos meses, com o da tela', () => {
  expect(lastMonths('2027-02', 3)).toEqual(['2026-12', '2027-01', '2027-02']);
});
