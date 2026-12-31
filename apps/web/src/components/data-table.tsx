'use client';

import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Funnel,
  Search,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useId, useState } from 'react';
import { pageNumbers, selectRows, type Sorting, type TableRow } from '../lib/table';
import { cardClass, linkClass } from './ui';

export interface Column {
  key: string;
  label: string;
  /** Se o título da coluna ordena a lista. */
  sorts?: boolean;
  /** Números ficam à direita. */
  numeric?: boolean;
  /** Fica de fora quando a tabela não tem largura para todas. No celular aparece. */
  wide?: boolean;
}

export interface Row extends TableRow {
  /** O que aparece em cada coluna. O que for nulo não aparece no celular. */
  cells: Record<string, ReactNode>;
  /** Nome da linha para o leitor de tela, nas listas em que se escolhem várias. */
  name?: string;
  actions?: ReactNode;
}

export interface Filter {
  key: string;
  label: string;
  /** Texto da opção que não filtra, como "Todos". */
  all: string;
  options: Record<string, string>;
}

/** O que fazer com as linhas marcadas. `clear` desmarca todas. */
export type SelectionActions = (ids: string[], clear: () => void) => ReactNode;

interface DataTableProps {
  /** Nome da lista para o leitor de tela. */
  label: string;
  /** O que a busca encontra, como "Buscar por nome ou telefone". */
  searchLabel: string;
  /** A coluna `title` identifica a linha. */
  columns: Column[];
  title: string;
  rows: Row[];
  filters?: Filter[];
  /** Botão que cadastra. */
  action?: ReactNode;
  /** Com isto, cada linha pode ser marcada. */
  selectionActions?: SelectionActions;
  /** O que dizer enquanto não há nada. */
  empty: ReactNode;
}

const PAGE_SIZES = [10, 20, 50];

const controlClass = 'min-h-11 w-full rounded-xl border border-primaria/60 bg-white px-3 text-base';

/**
 * Lista padrão do sistema: busca, filtros, ordem e páginas. Em telas estreitas, cada linha vira um
 * bloco. As funções (`role`) são escritas porque mudar o `display` as tira da tabela.
 */
export function DataTable({
  label,
  searchLabel,
  columns,
  title,
  rows,
  filters = [],
  action,
  selectionActions,
  empty,
}: DataTableProps) {
  // A busca geral abre a lista já filtrada.
  const linked = useSearchParams().get('busca') ?? '';
  const [query, setQuery] = useState(linked);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [sorting, setSorting] = useState<Sorting | null>(null);
  const [size, setSize] = useState(PAGE_SIZES[0]!);
  const [requestedPage, setPage] = useState(1);
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());

  const found = selectRows(rows, query.trim(), chosen, sorting);
  const pageCount = Math.max(1, Math.ceil(found.length / size));
  // Um filtro ou um arquivamento pode ter acabado com a página em que a pessoa estava.
  const page = Math.min(requestedPage, pageCount);
  const start = (page - 1) * size;
  const shown = found.slice(start, start + size);
  // O que o filtro esconde não conta: a ação só vale para o que a pessoa pode conferir na lista.
  const selected = found.flatMap(({ id }) => (marked.has(id) ? [id] : []));
  const mark = (ids: string[], isMarked: boolean) => {
    const next = new Set(selected);
    for (const id of ids) {
      if (isMarked) next.add(id);
      else next.delete(id);
    }
    setMarked(next);
  };
  const hasActions = rows.some(({ actions }) => actions);

  if (rows.length === 0) {
    return (
      <div className={`${cardClass} flex flex-col items-start gap-4`}>
        <div>{empty}</div>
        {action}
      </div>
    );
  }

  const restart = () => setPage(1);
  return (
    <div data-list className={`${cardClass} @container flex flex-col gap-4 p-4 sm:p-5`}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative min-w-full flex-1 @2xl:min-w-64">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-3 left-3 size-5 text-primaria"
          />
          <input
            type="search"
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              restart();
            }}
            className={`${controlClass} pl-10 text-ellipsis placeholder:text-primaria`}
          />
        </div>
        {filters.map(({ key, label, all, options }) => (
          <Select
            key={key}
            label={label}
            value={chosen[key] ?? ''}
            options={{ '': all, ...options }}
            onChange={(value) => {
              setChosen({ ...chosen, [key]: value });
              restart();
            }}
          />
        ))}
        <SortSelect columns={columns} sorting={sorting} onChange={setSorting} />
        {action && (
          <div className="order-first min-w-full *:w-full @2xl:order-none @2xl:min-w-0">
            {action}
          </div>
        )}
      </div>

      {selectionActions && shown.length > 0 && (
        <SelectionBar
          page={shown.map(({ id }) => id)}
          found={found.map(({ id }) => id)}
          selected={selected}
          onMark={mark}
        >
          {selectionActions(selected, () => setMarked(new Set()))}
        </SelectionBar>
      )}

      {shown.length > 0 ? (
        // Só rola de lado se um texto sem espaços for maior que a coluna.
        <div className="@4xl:overflow-x-auto">
          <table
            role="table"
            aria-label={label}
            className="block w-full text-left wrap-break-word @4xl:table"
          >
            <thead role="rowgroup" className="hidden @4xl:table-header-group">
              <tr role="row" className="bg-primaria-claro text-sm">
                {selectionActions && (
                  <th role="columnheader" className="w-0 rounded-l-xl">
                    <span className="sr-only">Selecionar</span>
                  </th>
                )}
                {columns.map((column) => (
                  <HeaderCell
                    key={column.key}
                    column={column}
                    sorting={sorting}
                    onSort={setSorting}
                  />
                ))}
                {hasActions && (
                  <th role="columnheader" className="rounded-r-xl px-3 py-3 font-semibold">
                    Ações
                  </th>
                )}
              </tr>
            </thead>
            <tbody
              role="rowgroup"
              className="grid gap-3 @2xl:grid-cols-2 @4xl:table-row-group @4xl:divide-y @4xl:divide-areia"
            >
              {shown.map((row) => (
                <tr
                  key={row.id}
                  role="row"
                  className="flex flex-col gap-2 rounded-2xl border border-areia p-4 @4xl:table-row @4xl:rounded-none @4xl:border-x-0 @4xl:hover:bg-fundo"
                >
                  {selectionActions && (
                    <td role="cell" className="-order-2 @4xl:table-cell @4xl:align-middle">
                      <label className="flex min-h-11 items-center gap-3 text-sm @4xl:min-w-11 @4xl:justify-center">
                        <input
                          type="checkbox"
                          aria-label={`Selecionar ${row.name ?? row.id}`}
                          checked={marked.has(row.id)}
                          onChange={(event) => mark([row.id], event.target.checked)}
                          className="size-5 accent-acao"
                        />
                        <span aria-hidden="true" className="@4xl:hidden">
                          Selecionar
                        </span>
                      </label>
                    </td>
                  )}
                  {columns.map((column) => (
                    <Cell key={column.key} column={column} isTitle={column.key === title}>
                      {row.cells[column.key]}
                    </Cell>
                  ))}
                  {hasActions && (
                    <td role="cell" className="mt-auto pt-1 @4xl:px-3 @4xl:py-2 @4xl:align-middle">
                      <div className="flex flex-wrap items-center gap-2 @4xl:flex-nowrap">
                        {row.actions}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>
          Nada encontrado.{' '}
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setChosen({});
              restart();
            }}
            className={`${linkClass} min-h-11`}
          >
            Limpar a busca e os filtros
          </button>
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p role="status" className="text-sm">
          {found.length === 0
            ? 'Nenhum registro'
            : `Mostrando ${start + 1} a ${start + shown.length} de ${found.length} ${found.length === 1 ? 'registro' : 'registros'}`}
        </p>
        {found.length > PAGE_SIZES[0]! && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <label className="flex items-center gap-2 text-sm">
              Itens por página
              <select
                value={size}
                onChange={(event) => {
                  setSize(Number(event.target.value));
                  restart();
                }}
                className={`${controlClass} w-20`}
              >
                {PAGE_SIZES.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </label>
            {pageCount > 1 && (
              <Pages
                label={`Páginas de ${label}`}
                page={page}
                count={pageCount}
                onChange={setPage}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface SelectionBarProps {
  /** As linhas à vista. */
  page: string[];
  /** Todas as que a busca e os filtros encontraram. */
  found: string[];
  selected: string[];
  onMark: (ids: string[], isMarked: boolean) => void;
  children: ReactNode;
}

function SelectionBar({ page, found, selected, onMark, children }: SelectionBarProps) {
  const chosen = new Set(selected);
  const onPage = page.filter((id) => chosen.has(id)).length;
  const isPageMarked = onPage === page.length;
  return (
    <div
      role="group"
      aria-label="Seleção"
      className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl bg-fundo px-3 py-2 text-sm"
    >
      <label className="flex min-h-11 items-center gap-3 font-medium">
        <input
          type="checkbox"
          checked={isPageMarked}
          ref={(input) => {
            if (input) input.indeterminate = onPage > 0 && !isPageMarked;
          }}
          onChange={() => onMark(page, !isPageMarked)}
          className="size-5 accent-acao"
        />
        Selecionar esta página
      </label>
      {isPageMarked && selected.length < found.length && (
        <button
          type="button"
          onClick={() => onMark(found, true)}
          className={`${linkClass} min-h-11`}
        >
          Selecionar todas as {found.length} da lista
        </button>
      )}
      <p role="status">
        {selected.length === 0
          ? 'Nenhuma selecionada'
          : `${selected.length} ${selected.length === 1 ? 'selecionada' : 'selecionadas'}`}
      </p>
      <div className="flex flex-wrap items-center gap-3 sm:ml-auto">{children}</div>
    </div>
  );
}

interface SelectProps {
  label: string;
  value: string;
  options: Record<string, string>;
  onChange: (value: string) => void;
  icon?: typeof Funnel;
  className?: string;
}

function Select({
  label,
  value,
  options,
  onChange,
  icon: Icon = Funnel,
  className = '',
}: SelectProps) {
  const id = useId();
  return (
    <div className={`flex min-w-32 flex-1 flex-col gap-1 @2xl:max-w-52 ${className}`}>
      <label htmlFor={id} className="flex items-center gap-1.5 text-sm font-medium">
        <Icon aria-hidden="true" className="size-4 text-primaria" />
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={controlClass}
      >
        {Object.entries(options).map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

interface SortProps {
  sorting: Sorting | null;
  onChange: (sorting: Sorting | null) => void;
}

/** Em blocos não há títulos de coluna para tocar. */
function SortSelect({ columns, sorting, onChange }: SortProps & { columns: Column[] }) {
  const sortable = columns.filter(({ sorts }) => sorts);
  if (sortable.length === 0) return null;
  return (
    <Select
      label="Ordenar por"
      icon={ArrowDownUp}
      className="@4xl:hidden"
      value={sorting ? `${sorting.column} ${sorting.descending ? 'desce' : 'sobe'}` : ''}
      options={{
        '': 'Padrão',
        ...Object.fromEntries(
          sortable.flatMap(({ key, label }) => [
            [`${key} sobe`, `${label}, crescente`],
            [`${key} desce`, `${label}, decrescente`],
          ]),
        ),
      }}
      onChange={(value) => {
        const [column, direction] = value.split(' ');
        onChange(column ? { column, descending: direction === 'desce' } : null);
      }}
    />
  );
}

/** `@4xl:hidden` só entre a largura de bloco e a que cabe tudo. */
const wideClass = ({ wide }: Column) => (wide ? '@4xl:hidden @6xl:table-cell' : '@4xl:table-cell');

interface HeaderCellProps {
  column: Column;
  sorting: Sorting | null;
  onSort: (sorting: Sorting | null) => void;
}

function HeaderCell({ column, sorting, onSort }: HeaderCellProps) {
  const { key, label, sorts, numeric } = column;
  const direction = sorting?.column === key ? (sorting.descending ? 'desce' : 'sobe') : null;
  const Icon = direction === 'sobe' ? ArrowUp : direction === 'desce' ? ArrowDown : ArrowDownUp;
  const ariaSort =
    direction === 'sobe' ? 'ascending' : direction === 'desce' ? 'descending' : undefined;
  return (
    <th
      role="columnheader"
      aria-sort={ariaSort}
      className={`px-3 font-semibold first:rounded-l-xl last:rounded-r-xl ${wideClass(column)} ${numeric ? 'text-right' : ''}`}
    >
      {sorts ? (
        <button
          type="button"
          onClick={() => onSort({ column: key, descending: direction === 'sobe' })}
          className="inline-flex min-h-11 items-center gap-1.5 text-left"
        >
          {label}
          <Icon aria-hidden="true" className="size-4 shrink-0 text-primaria" />
        </button>
      ) : (
        label
      )}
    </th>
  );
}

interface CellProps {
  column: Column;
  isTitle: boolean;
  children: ReactNode;
}

function Cell({ column, isTitle, children }: CellProps) {
  if (isTitle) {
    return (
      <th
        role="rowheader"
        scope="row"
        className="-order-1 text-lg font-semibold @4xl:table-cell @4xl:px-3 @4xl:py-2 @4xl:text-sm"
      >
        {children}
      </th>
    );
  }
  const isEmpty = children === null || children === undefined;
  return (
    <td
      role="cell"
      className={`${isEmpty ? 'hidden' : 'flex'} items-baseline justify-between gap-4 text-right text-sm @4xl:px-3 @4xl:py-2 @4xl:align-middle ${wideClass(column)} ${column.numeric ? 'whitespace-nowrap' : '@4xl:text-left'}`}
    >
      <span className="shrink-0 text-left text-primaria @4xl:hidden">{column.label}</span>
      <span className="min-w-0">{children}</span>
    </td>
  );
}

interface PagesProps {
  label: string;
  page: number;
  count: number;
  onChange: (page: number) => void;
}

function Pages({ label, page, count, onChange }: PagesProps) {
  const steps = [
    { label: 'Primeira página', icon: ChevronsLeft, target: 1, disabled: page === 1 },
    { label: 'Página anterior', icon: ChevronLeft, target: page - 1, disabled: page === 1 },
    { label: 'Próxima página', icon: ChevronRight, target: page + 1, disabled: page === count },
    { label: 'Última página', icon: ChevronsRight, target: count, disabled: page === count },
  ].map(({ label, icon: Icon, target, disabled }) => (
    <li key={label}>
      <button
        type="button"
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={() => onChange(target)}
        className={`${pageClass} disabled:opacity-40`}
      >
        <Icon aria-hidden="true" className="size-4" />
      </button>
    </li>
  ));
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap items-center gap-1">
        {steps.slice(0, 2)}
        {pageNumbers(page, count).map((number, index) =>
          number === null ? (
            <li key={`salto-${index}`} aria-hidden="true" className="px-1">
              …
            </li>
          ) : (
            <li key={number}>
              <button
                type="button"
                aria-label={`Página ${number}`}
                aria-current={number === page ? 'page' : undefined}
                onClick={() => onChange(number)}
                className={`${pageClass} aria-[current]:border-acao aria-[current]:bg-acao aria-[current]:text-white`}
              >
                {number}
              </button>
            </li>
          ),
        )}
        {steps.slice(2)}
      </ul>
    </nav>
  );
}

const pageClass =
  'flex h-10 min-w-8 items-center justify-center rounded-lg border border-areia bg-white px-2 text-sm font-medium enabled:hover:bg-primaria-claro sm:min-w-10';
