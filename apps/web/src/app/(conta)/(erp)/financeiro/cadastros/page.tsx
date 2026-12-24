import { Tags } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../components/area';
import type { ReactNode } from 'react';
import { PageHeader } from '../../../../../components/page-header';
import { cardClass } from '../../../../../components/ui';
import { formatDate } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import { type Company, getAccounts, getCategories } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { AddAccount, AddCategory } from './add-forms';
import { ItemActions } from './item-actions';
import { ACCOUNT_KINDS, CATEGORY_KINDS } from './labels';

export const metadata: Metadata = { title: 'Contas e categorias' };

export default async function RegistriesPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader
        icon={Tags}
        title="Contas e categorias"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      />
      <Area capability="FINANCIAL">
        {(company) => <Registry key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Registry({ company }: { company: Company }) {
  const [accounts, categories] = await Promise.all([
    getAccounts(company.id),
    getCategories(company.id),
  ]);
  return (
    <>
      <Section
        id={`contas-${company.id}`}
        title="Contas financeiras"
        empty="Nenhuma conta ainda. Cadastre onde o dinheiro da empresa fica, como o caixa e o banco."
        add={<AddAccount companyId={company.id} />}
      >
        {accounts.map((account) => (
          <Item key={account.id} {...account}>
            <p>{ACCOUNT_KINDS[account.kind]}</p>
            <p>
              Saldo inicial de {formatReais(account.openingBalance)} em{' '}
              {formatDate(account.openingDate)}
            </p>
            <ItemActions
              companyId={company.id}
              resource="financial-accounts"
              id={account.id}
              name={account.name}
              archived={account.archived}
            />
          </Item>
        ))}
      </Section>
      <Section
        id={`categorias-${company.id}`}
        title="Categorias"
        empty="Nenhuma categoria ainda. Elas separam receitas e despesas, como vendas e aluguel."
        add={<AddCategory companyId={company.id} />}
      >
        {categories.map((category) => (
          <Item key={category.id} {...category}>
            <p>{CATEGORY_KINDS[category.kind]}</p>
            <ItemActions
              companyId={company.id}
              resource="financial-categories"
              id={category.id}
              name={category.name}
              archived={category.archived}
            />
          </Item>
        ))}
      </Section>
    </>
  );
}

interface SectionProps {
  id: string;
  title: string;
  empty: string;
  add: ReactNode;
  children: ReactNode[];
}

function Section({ id, title, empty, add, children }: SectionProps) {
  return (
    <section aria-labelledby={id} className="flex flex-col items-start gap-4">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children.length > 0 ? (
        <ul className="grid w-full gap-4 md:grid-cols-2">{children}</ul>
      ) : (
        <p>{empty}</p>
      )}
      {add}
    </section>
  );
}

function Item({
  name,
  archived,
  children,
}: {
  name: string;
  archived: boolean;
  children: ReactNode;
}) {
  return (
    <li
      className={`${cardClass} flex flex-col gap-1 wrap-anywhere ${archived ? 'border-dashed' : ''}`}
    >
      <h3 className="font-semibold">
        {name}
        {archived && <span className="font-normal"> (arquivada)</span>}
      </h3>
      {children}
    </li>
  );
}
