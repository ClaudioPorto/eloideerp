import { Landmark } from 'lucide-react';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { STATUS_FILTER, statusOf } from '../../../../../components/filters';
import { ActiveChip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { formatDate } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import { type Company, getAccounts, getCards } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { AddAccount, AddCard } from './add-forms';
import { CardActions } from './card-fields';
import { ItemActions } from './item-actions';
import { ACCOUNT_KINDS } from './labels';

export const metadata: Metadata = { title: 'Caixa, bancos e cartões' };

export default async function RegistriesPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader
        icon={Landmark}
        title="Caixa, bancos e cartões"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      >
        Onde o dinheiro da empresa fica e os cartões que ela usa.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Registry key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Registry({ company }: { company: Company }) {
  const [accounts, cards] = await Promise.all([getAccounts(company.id), getCards(company.id)]);
  return (
    <>
      <Section id={`contas-${company.id}`} title="Caixa e bancos">
        <DataTable
          label="Caixa e bancos"
          searchLabel="Buscar por nome"
          title="name"
          columns={[
            { key: 'name', label: 'Nome', sorts: true },
            { key: 'kind', label: 'Tipo', sorts: true },
            { key: 'balance', label: 'Saldo inicial', sorts: true, numeric: true },
            { key: 'date', label: 'Desde', sorts: true },
            { key: 'status', label: 'Status' },
          ]}
          filters={[STATUS_FILTER]}
          action={<AddAccount companyId={company.id} />}
          empty="Nenhum caixa ou banco ainda. Cadastre onde o dinheiro da empresa fica."
          rows={accounts.map((account) => {
            const { id, name, kind, openingBalance, openingDate, archived } = account;
            return {
              id,
              search: `${name} ${ACCOUNT_KINDS[kind]}`,
              sort: {
                name,
                kind: ACCOUNT_KINDS[kind],
                balance: Number(openingBalance),
                date: openingDate,
              },
              filters: { status: statusOf(account) },
              cells: {
                name,
                kind: ACCOUNT_KINDS[kind],
                balance: formatReais(openingBalance),
                date: formatDate(openingDate),
                status: <ActiveChip archived={archived} />,
              },
              actions: (
                <ItemActions
                  companyId={company.id}
                  resource="financial-accounts"
                  id={id}
                  name={name}
                  archived={archived}
                />
              ),
            };
          })}
        />
      </Section>
      <Section id={`cartoes-${company.id}`} title="Cartões de crédito">
        <DataTable
          label="Cartões de crédito"
          searchLabel="Buscar por nome"
          title="name"
          columns={[
            { key: 'name', label: 'Nome', sorts: true },
            { key: 'closing', label: 'Fecha no dia', sorts: true },
            { key: 'due', label: 'Vence no dia', sorts: true },
            { key: 'status', label: 'Status' },
          ]}
          filters={[STATUS_FILTER]}
          action={<AddCard companyId={company.id} />}
          empty="Nenhum cartão ainda. Se a empresa usa um, cadastre para juntar as compras na fatura."
          rows={cards.map((card) => {
            const { id, name, closingDay, dueDay, archived } = card;
            return {
              id,
              search: name,
              sort: { name, closing: closingDay, due: dueDay },
              filters: { status: statusOf(card) },
              cells: {
                name,
                closing: closingDay,
                due: dueDay,
                status: <ActiveChip archived={archived} />,
              },
              actions: <CardActions companyId={company.id} card={card} />,
            };
          })}
        />
      </Section>
    </>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}
