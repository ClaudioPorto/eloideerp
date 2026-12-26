import { PERIODS } from '../lib/table';
import type { Filter } from './data-table';

/** Filtros iguais em mais de uma lista. */

export const STATUS_FILTER: Filter = {
  key: 'status',
  label: 'Status',
  all: 'Todos',
  options: { ativo: 'Ativos', inativo: 'Inativos' },
};

export const statusOf = ({ archived }: { archived: boolean }) => [archived ? 'inativo' : 'ativo'];

export const periodFilter = (label: string): Filter => ({
  key: 'periodo',
  label,
  all: 'Todos',
  options: PERIODS,
});

/** Só as opções que aparecem na lista, em ordem alfabética. */
export const choicesOf = (items: ({ id: string; name: string } | null)[]) =>
  Object.fromEntries(
    items
      .flatMap((item) => (item ? [item] : []))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      .map(({ id, name }) => [id, name]),
  );
