import { ArrowDownRight, ArrowUpRight, Clock, Tags } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { STATUS_FILTER, statusOf } from '../../../../../components/filters';
import { ActiveChip, Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { Stats } from '../../../../../components/stats';
import { type CategoryKind, type Company, getCategories } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { AddCategory } from '../cadastros/add-forms';
import { ItemActions } from '../cadastros/item-actions';
import { CATEGORY_KINDS } from '../cadastros/labels';

export const metadata: Metadata = { title: 'Categorias' };

export default async function CategoriesPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader icon={Tags} title="Categorias" parent={{ label: 'Cadastros' }}>
        Separam o que entra e o que sai, como vendas e aluguel.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Categories key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Categories({ company }: { company: Company }) {
  const categories = await getCategories(company.id);
  const count = (kind: CategoryKind) =>
    String(categories.filter((category) => category.kind === kind).length);
  return (
    <>
      <Stats
        items={[
          {
            label: 'Total de categorias',
            value: String(categories.length),
            icon: Tags,
            tone: 'neutral',
          },
          { label: 'De receita', value: count('INCOME'), icon: ArrowUpRight, tone: 'success' },
          { label: 'De despesa', value: count('EXPENSE'), icon: ArrowDownRight, tone: 'action' },
          {
            label: 'Inativas',
            value: String(categories.filter(({ archived }) => archived).length),
            icon: Clock,
            tone: 'warning',
          },
        ]}
      />
      <DataTable
        label="Categorias"
        searchLabel="Buscar por nome"
        title="name"
        columns={[
          { key: 'name', label: 'Nome', sorts: true },
          { key: 'kind', label: 'Tipo', sorts: true },
          { key: 'status', label: 'Status' },
        ]}
        filters={[
          { key: 'kind', label: 'Tipo', all: 'Todos', options: CATEGORY_KINDS },
          STATUS_FILTER,
        ]}
        action={<AddCategory companyId={company.id} />}
        empty="Nenhuma categoria ainda. Elas separam receitas e despesas, como vendas e aluguel."
        rows={categories.map((category) => {
          const { id, name, kind, archived } = category;
          return {
            id,
            search: name,
            sort: { name, kind: CATEGORY_KINDS[kind] },
            filters: { kind: [kind], status: statusOf(category) },
            cells: {
              name,
              kind: (
                <Chip tone={kind === 'INCOME' ? 'success' : 'action'}>{CATEGORY_KINDS[kind]}</Chip>
              ),
              status: <ActiveChip archived={archived} />,
            },
            actions: (
              <ItemActions
                companyId={company.id}
                resource="financial-categories"
                id={id}
                name={name}
                archived={archived}
              />
            ),
          };
        })}
      />
    </>
  );
}
