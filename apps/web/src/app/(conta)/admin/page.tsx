import { CircleDollarSign, Clock, Eye, TriangleAlert, Users } from 'lucide-react';
import type { Metadata } from 'next';
import { DataTable } from '../../../components/data-table';
import { periodFilter } from '../../../components/filters';
import { Chip } from '../../../components/icon-tile';
import { PageHeader } from '../../../components/page-header';
import { RowLink } from '../../../components/row-button';
import { Stats } from '../../../components/stats';
import { requireAdmin } from '../../../lib/admin';
import { lastDayOf } from '../../../lib/contract';
import { formatDate, todayInBrazil } from '../../../lib/dates';
import { formatCnpj } from '../../../lib/document';
import { formatReais } from '../../../lib/money';
import { type Customer, getCustomers } from '../../../lib/session';
import {
  isOpen,
  monthlyRevenue,
  priceText,
  type Situation,
  situationOf,
  SITUATIONS,
} from '../../../lib/subscriptions';
import { periodsOf, shareOf } from '../../../lib/table';

export const metadata: Metadata = { title: 'Clientes do EloideERP' };

/** Nome para achar o cliente. Quem se cadastrou e parou antes da empresa não é cliente ainda. */
const nameOf = ({ company, owner }: Customer) =>
  company?.tradeName ?? company?.legalName ?? owner?.name ?? 'Sem nome';

export default async function CustomersPage() {
  await requireAdmin();
  const customers = await getCustomers();
  const today = todayInBrazil();
  const situations = customers.map(situationOf);
  const count = (...wanted: Situation[]) =>
    situations.filter((situation) => wanted.includes(situation)).length;
  return (
    <>
      <PageHeader icon={Users} title="Clientes do EloideERP">
        Quem se cadastrou, a licença e a assinatura de cada um. O que eles registram no sistema não
        aparece aqui.
      </PageHeader>
      <Stats
        items={[
          {
            label: 'Clientes',
            value: String(customers.length),
            note: `${count('assinante', 'atrasado')} com assinatura`,
            icon: Users,
            tone: 'neutral',
          },
          {
            label: 'Em teste grátis',
            value: String(count('teste')),
            share: shareOf(count('teste'), customers.length),
            icon: Clock,
            tone: 'warning',
          },
          {
            label: 'Receita por mês',
            value: formatReais(monthlyRevenue(customers)),
            note: 'Assinaturas pagas, antes das taxas',
            icon: CircleDollarSign,
            tone: 'success',
          },
          {
            label: 'Pagamento atrasado',
            value: String(count('atrasado')),
            icon: TriangleAlert,
            tone: 'action',
          },
        ]}
      />
      <DataTable
        label="Clientes"
        searchLabel="Buscar por empresa, CNPJ, nome ou e-mail"
        title="name"
        columns={[
          { key: 'name', label: 'Empresa', sorts: true },
          { key: 'owner', label: 'Responsável', sorts: true },
          { key: 'since', label: 'Cliente desde', sorts: true, wide: true },
          { key: 'situation', label: 'Situação' },
          { key: 'until', label: 'Licença até', sorts: true },
          { key: 'plan', label: 'Plano', sorts: true },
        ]}
        filters={[
          {
            key: 'situation',
            label: 'Situação',
            all: 'Todas',
            options: Object.fromEntries(
              Object.entries(SITUATIONS).map(([key, { label }]) => [key, label]),
            ),
          },
          periodFilter('Cadastro'),
        ]}
        empty="Ninguém cadastrou uma empresa ainda."
        rows={customers.map((customer, index) => {
          const { id, createdAt, owner, company, license, subscription } = customer;
          const name = nameOf(customer);
          const since = todayInBrazil(new Date(createdAt));
          const situation = situations[index]!;
          const { label, tone } = SITUATIONS[situation];
          const cnpj = company?.cnpj;
          const current = isOpen(subscription) ? subscription : null;
          return {
            id,
            search: [
              name,
              company?.legalName,
              cnpj,
              cnpj && formatCnpj(cnpj),
              owner?.name,
              owner?.email,
            ].join(' '),
            sort: {
              name,
              owner: owner?.name ?? null,
              since: createdAt,
              until: license?.validTo ?? null,
              plan: current?.plan ?? null,
            },
            filters: { situation: [situation], periodo: periodsOf(since, today) },
            cells: {
              name: (
                <>
                  <span className="wrap-anywhere">{name}</span>
                  {cnpj && <span className="block text-xs font-normal">{formatCnpj(cnpj)}</span>}
                </>
              ),
              owner: owner && (
                <>
                  {owner.name}
                  <span className="block text-xs wrap-anywhere">{owner.email}</span>
                </>
              ),
              since: formatDate(since),
              situation: (
                <Chip dot tone={tone}>
                  {label}
                </Chip>
              ),
              until:
                license && (license.validTo ? formatDate(lastDayOf(license.validTo)) : 'Sem prazo'),
              plan: current && (
                <>
                  {current.plan}
                  <span className="block text-xs">{priceText(current)}</span>
                </>
              ),
            },
            actions: <RowLink icon={Eye} label="Ver" item={name} href={`/admin/clientes/${id}`} />,
          };
        })}
      />
    </>
  );
}
