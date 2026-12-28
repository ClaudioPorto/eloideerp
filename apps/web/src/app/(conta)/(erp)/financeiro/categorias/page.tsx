import { ArrowDownRight, ArrowUpRight, Clock, CornerDownRight, Tags } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { STATUS_FILTER, statusOf } from '../../../../../components/filters';
import { ActiveChip, Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { Stats } from '../../../../../components/stats';
import { placeCategories } from '../../../../../lib/categories';
import { type CategoryKind, type Company, getCategories } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { AddCategory, CategoryActions } from '../cadastros/category-forms';
import { CATEGORY_KINDS } from '../cadastros/labels';

export const metadata: Metadata = { title: 'Categorias' };

export default async function CategoriesPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader icon={Tags} title="Categorias" parent={{ label: 'Cadastros' }}>
        Separam o que entra e o que sai, como vendas e aluguel. Uma categoria pode reunir outras: os
        valores das subcategorias somam nela.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Categories key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Categories({ company }: { company: Company }) {
  const categories = await getCategories(company.id);
  const placed = placeCategories(categories);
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
          { key: 'parent', label: 'Categoria pai', sorts: true },
          { key: 'kind', label: 'Tipo', sorts: true },
          { key: 'status', label: 'Status' },
        ]}
        filters={[
          { key: 'kind', label: 'Tipo', all: 'Todos', options: CATEGORY_KINDS },
          STATUS_FILTER,
        ]}
        action={<AddCategory companyId={company.id} categories={categories} />}
        empty="Nenhuma categoria ainda. Elas separam receitas e despesas, como vendas e aluguel."
        rows={placed.map((category) => {
          const { id, name, kind, archived, path, lineage } = category;
          const parent = placed.find((item) => item.id === category.parentId)?.path ?? null;
          return {
            id,
            search: path,
            sort: { name, parent, kind: CATEGORY_KINDS[kind] },
            filters: { kind: [kind], status: statusOf(category) },
            cells: {
              name: (
                <span
                  className="flex items-center gap-2"
                  // Cada nível entra um pouco mais, sem espremer o nome no celular.
                  style={{ paddingLeft: `${Math.min(lineage.length - 1, 4)}rem` }}
                >
                  {lineage.length > 1 && (
                    <CornerDownRight aria-hidden="true" className="size-4 shrink-0 text-primaria" />
                  )}
                  {name}
                </span>
              ),
              parent,
              kind: (
                <Chip tone={kind === 'INCOME' ? 'success' : 'action'}>{CATEGORY_KINDS[kind]}</Chip>
              ),
              status: <ActiveChip archived={archived} />,
            },
            actions: (
              <CategoryActions companyId={company.id} categories={categories} category={category} />
            ),
          };
        })}
      />
    </>
  );
}
