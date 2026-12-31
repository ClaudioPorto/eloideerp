import { Repeat } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { PageHeader } from '../../../../../components/page-header';
import { linkClass } from '../../../../../components/ui';
import { categoryFilter } from '../../../../../lib/categories';
import { formatReais } from '../../../../../lib/money';
import {
  type Company,
  getCategories,
  getOwnerRecord,
  getRecurringTitles,
} from '../../../../../lib/session';
import { installmentText } from '../../../../../lib/vehicle-bills';
import { requireWorkspace } from '../../../../../lib/workspace';
import { KindChip, TITLE_KINDS } from '../labels';
import { RecurringActions } from './recurring-actions';

export const metadata: Metadata = { title: 'Contas fixas' };

export default async function RecurringPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader
        icon={Repeat}
        title="Contas fixas"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      >
        O que você paga ou recebe todo mês. Cada mês aparece sozinho em{' '}
        <Link href="/financeiro/titulos" className={linkClass}>
          A pagar e a receber
        </Link>
        , 30 dias antes, e você confirma o pagamento lá.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Recurring key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Recurring({ company }: { company: Company }) {
  const [items, categories, record] = await Promise.all([
    getRecurringTitles(company.id),
    getCategories(company.id),
    getOwnerRecord(company.id),
  ]);
  const byCategory = categoryFilter(
    categories,
    items.map(({ category }) => category),
  );
  return (
    <>
      <DataTable
        label="Contas fixas"
        searchLabel="Buscar por descrição, categoria ou nome"
        title="description"
        columns={[
          { key: 'description', label: 'Descrição', sorts: true },
          { key: 'kind', label: 'Tipo', sorts: true },
          { key: 'category', label: 'Categoria', sorts: true },
          { key: 'contact', label: 'Cliente ou fornecedor', sorts: true, wide: true },
          { key: 'day', label: 'Quando', sorts: true },
          { key: 'amount', label: 'Valor', sorts: true, numeric: true },
        ]}
        filters={[
          { key: 'kind', label: 'Tipo', all: 'Todos', options: TITLE_KINDS },
          {
            key: 'category',
            label: 'Categoria',
            all: 'Todas',
            options: byCategory.options,
          },
        ]}
        empty="Nenhuma conta fixa ainda. Para criar, use “Registrar entrada ou saída”, escolha “Ainda não paguei”, “Ainda não recebi” ou o cartão, e marque “Repete todo mês”."
        rows={items.map((recurring) => {
          const { id, kind, amount, description, startDate, category, contact, card } = recurring;
          const day = Number(startDate.slice(8));
          return {
            id,
            search: [description, byCategory.pathOf(category), contact?.name, card?.name].join(' '),
            sort: {
              description,
              kind: TITLE_KINDS[kind],
              category: category.name,
              contact: contact?.name ?? null,
              day,
              amount: Number(amount),
            },
            filters: { kind: [kind], category: byCategory.lineageOf(category.id) },
            cells: {
              description,
              kind: <KindChip kind={kind}>{TITLE_KINDS[kind]}</KindChip>,
              category: category.name,
              contact: contact?.name ?? null,
              day: (
                <>
                  {card ? `Todo dia ${day}, pago com ${card.name}` : `Vence todo dia ${day}`}
                  <span className="block text-sm">
                    {installmentText(recurring) ?? 'Sem data para acabar'}
                  </span>
                </>
              ),
              amount: formatReais(amount),
            },
            actions:
              record?.owner && record.salaryTitle?.id === id ? (
                <Link
                  href={`/colaboradores/${record.owner.id}`}
                  aria-label={`Mudar ${description}`}
                  className={`${linkClass} inline-block py-1.5`}
                >
                  Mudar
                </Link>
              ) : (
                <RecurringActions companyId={company.id} recurring={recurring} />
              ),
          };
        })}
      />
    </>
  );
}
