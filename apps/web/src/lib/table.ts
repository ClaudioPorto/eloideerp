/** Contas das listas do sistema: busca, filtros, ordem e páginas. */

export interface TableRow {
  id: string;
  /** Tudo o que a busca encontra nesta linha. */
  search: string;
  /** Valor de cada coluna que ordena. */
  sort?: Record<string, string | number | null>;
  /** Opções de cada filtro em que a linha entra. */
  filters?: Record<string, string[]>;
}

export interface Sorting {
  column: string;
  descending: boolean;
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Todas as palavras digitadas, em qualquer ordem, sem diferença de acento ou maiúscula. */
export function matches(search: string, query: string): boolean {
  const text = plain(search);
  return plain(query)
    .split(/\s+/)
    .every((word) => text.includes(word));
}

const COLLATOR = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

function compare(a: string | number, b: string | number): number {
  return typeof a === 'number' && typeof b === 'number'
    ? a - b
    : COLLATOR.compare(String(a), String(b));
}

/** Um filtro vazio não filtra. O que não tem valor na coluna fica no fim, nas duas direções. */
export function selectRows<Row extends TableRow>(
  rows: Row[],
  query: string,
  filters: Record<string, string>,
  sorting: Sorting | null,
): Row[] {
  const found = rows.filter(
    (row) =>
      matches(row.search, query) &&
      Object.entries(filters).every(
        ([filter, value]) => !value || row.filters?.[filter]?.includes(value),
      ),
  );
  if (!sorting) return found;
  const { column, descending } = sorting;
  return found.sort((a, b) => {
    const [first, second] = [a.sort?.[column] ?? null, b.sort?.[column] ?? null];
    if (first === null || second === null) return Number(first === null) - Number(second === null);
    return descending ? compare(second, first) : compare(first, second);
  });
}

/** Páginas que viram botão: a primeira, a última e as vizinhas da atual. `null` é o "…". */
export function pageNumbers(page: number, count: number): (number | null)[] {
  const near = Array.from({ length: count }, (_, index) => index + 1).filter(
    (number) => number === 1 || number === count || Math.abs(number - page) <= 1,
  );
  return near.flatMap((number, index) => {
    const gap = number - (near[index - 1] ?? 0);
    // Um salto de uma página só mostra a própria página.
    if (gap === 2) return [number - 1, number];
    return gap > 2 ? [null, number] : [number];
  });
}

export const PERIODS = {
  recentes: 'Últimos 30 dias',
  mes: 'Este mês',
  ano: 'Este ano',
};

/** Períodos em que um dia AAAA-MM-DD entra. */
export function periodsOf(date: string, today: string): (keyof typeof PERIODS)[] {
  const days = (Date.parse(today) - Date.parse(date)) / 86_400_000;
  return [
    ...(days >= 0 && days < 30 ? (['recentes'] as const) : []),
    ...(date.slice(0, 7) === today.slice(0, 7) ? (['mes'] as const) : []),
    ...(date.slice(0, 4) === today.slice(0, 4) ? (['ano'] as const) : []),
  ];
}

/** Código de cada cadastro, pela ordem em que entrou. Nada é apagado, então ele não muda. */
export function codesOf(items: { id: string; createdAt: string }[]): Map<string, string> {
  return new Map(
    [...items]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
      .map(({ id }, index) => [id, String(index + 1).padStart(4, '0')]),
  );
}

/** "84,7%" de um total. Vazio quando não há total. */
export const shareOf = (part: number, total: number): string =>
  total === 0
    ? ''
    : new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 }).format(
        part / total,
      );
