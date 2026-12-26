import { describe, expect, it } from 'vitest';
import { codesOf, matches, pageNumbers, periodsOf, selectRows, shareOf } from './table';

describe('busca', () => {
  it('ignora acento, maiúscula e a ordem das palavras', () => {
    const search = 'João Pedro Martins 529.982.247-25 52998224725';
    for (const query of ['', 'joao', 'MARTINS joão', '529.982', '5299822', ' pedro ']) {
      expect(matches(search, query)).toBe(true);
    }
    expect(matches(search, 'joao silva')).toBe(false);
  });
});

describe('filtros e ordem', () => {
  const rows = [
    { id: 'b', search: 'Bia', sort: { valor: 9 }, filters: { tipo: ['x', 'y'] } },
    { id: 'n', search: 'Nada', filters: { tipo: ['y'] } },
    { id: 'a', search: 'Ávila', sort: { valor: 10 }, filters: { tipo: ['x'] } },
  ];
  const ids = (...options: [string, Record<string, string>, Parameters<typeof selectRows>[3]]) =>
    selectRows(rows, ...options).map(({ id }) => id);

  it('sem ordem escolhida, mantém a que veio', () => {
    expect(ids('', { tipo: '' }, null)).toEqual(['b', 'n', 'a']);
    expect(ids('', { tipo: 'x' }, null)).toEqual(['b', 'a']);
    expect(ids('avi', { tipo: 'x' }, null)).toEqual(['a']);
  });

  it('ordena números como números e deixa o que não tem valor no fim', () => {
    expect(ids('', {}, { column: 'valor', descending: false })).toEqual(['b', 'a', 'n']);
    expect(ids('', {}, { column: 'valor', descending: true })).toEqual(['a', 'b', 'n']);
    expect(rows.map(({ id }) => id)).toEqual(['b', 'n', 'a']);
  });
});

it.each([
  [1, 1, [1]],
  [1, 5, [1, 2, null, 5]],
  [1, 3, [1, 2, 3]],
  [3, 5, [1, 2, 3, 4, 5]],
  [6, 31, [1, null, 5, 6, 7, null, 31]],
])('na página %i de %i mostra %j', (page, count, numbers) => {
  expect(pageNumbers(page, count)).toEqual(numbers);
});

it('separa os períodos de um dia', () => {
  expect(periodsOf('2026-12-26', '2026-12-26')).toEqual(['recentes', 'mes', 'ano']);
  expect(periodsOf('2026-11-27', '2026-12-26')).toEqual(['recentes', 'ano']);
  expect(periodsOf('2026-11-26', '2026-12-26')).toEqual(['ano']);
  expect(periodsOf('2025-12-30', '2026-01-02')).toEqual(['recentes']);
  expect(periodsOf('2026-12-31', '2026-12-26')).toEqual(['mes', 'ano']);
});

it('dá o código pela ordem do cadastro', () => {
  const codes = codesOf([
    { id: 'novo', createdAt: '2026-12-02T10:00:00.000Z' },
    { id: 'antigo', createdAt: '2026-12-01T10:00:00.000Z' },
  ]);
  expect([codes.get('antigo'), codes.get('novo')]).toEqual(['0001', '0002']);
});

it('mostra a parte de um total', () => {
  expect([shareOf(210, 248), shareOf(1, 2), shareOf(0, 0)]).toEqual(['84,7%', '50%', '']);
});
