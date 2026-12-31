'use client';

import { DataTable, type Filter } from '../../../../../components/data-table';
import { Chip } from '../../../../../components/icon-tile';
import { formatDate } from '../../../../../lib/dates';
import { byUrgency, obligationId, obligationName } from '../../../../../lib/obligations';
import type { Obligation } from '../../../../../lib/session';
import { MarkMany } from './mark-many';
import { MarkObligation } from './mark-obligation';

const STATUSES = {
  PAST_DUE: { label: 'Vencida, sem registro', tone: 'action' },
  PENDING: { label: 'A vencer', tone: 'neutral' },
  DONE: { label: 'Registrada', tone: 'success' },
} as const satisfies Record<Obligation['status'], object>;

interface ObligationsTableProps {
  companyId: string;
  items: Obligation[];
  today: string;
}

export function ObligationsTable({ companyId, items, today }: ObligationsTableProps) {
  const years = [...new Set(items.map(({ period }) => period.slice(0, 4)))].sort().reverse();
  const filters: Filter[] = [
    {
      key: 'situacao',
      label: 'Situação',
      all: 'Todas',
      options: { PAST_DUE: 'Vencidas', PENDING: 'A vencer', DONE: 'Registradas' },
    },
    {
      key: 'ano',
      label: 'Ano',
      all: 'Todos',
      // O espaço mantém a ordem: chaves só de números iriam para a ordem crescente.
      options: Object.fromEntries(years.map((year) => [`ano ${year}`, year])),
    },
    {
      key: 'tipo',
      label: 'Tipo',
      all: 'Todos',
      options: { DAS: 'DAS', DASN_SIMEI: 'Declaração anual' },
    },
  ];
  return (
    <DataTable
      label="Obrigações do MEI"
      searchLabel="Buscar por mês ou ano"
      columns={[
        { key: 'name', label: 'Obrigação', sorts: true },
        { key: 'dueDate', label: 'Vencimento', sorts: true },
        { key: 'status', label: 'Situação' },
        { key: 'doneOn', label: 'Feita em', sorts: true },
      ]}
      title="name"
      filters={filters}
      rows={byUrgency(items).map((item) => {
        const { obligation, period, dueDate, doneOn, status } = item;
        const { label, tone } = STATUSES[status];
        const name = obligationName(item);
        return {
          id: obligationId(item),
          name,
          search: `${name} ${formatDate(dueDate)}`,
          sort: { name: `${obligation} ${period}`, dueDate, doneOn },
          filters: {
            situacao: [status],
            ano: [`ano ${period.slice(0, 4)}`],
            tipo: [obligation],
          },
          cells: {
            name,
            dueDate: formatDate(dueDate),
            status: <Chip tone={tone}>{label}</Chip>,
            doneOn: doneOn && formatDate(doneOn),
          },
          actions: <MarkObligation companyId={companyId} item={item} today={today} />,
        };
      })}
      selectionActions={(ids, clear) => (
        <MarkMany
          companyId={companyId}
          selected={items.filter((item) => ids.includes(obligationId(item)))}
          today={today}
          onDone={clear}
        />
      )}
      empty={<p>Nenhuma obrigação do MEI para mostrar.</p>}
    />
  );
}
