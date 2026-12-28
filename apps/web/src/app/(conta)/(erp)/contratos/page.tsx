import { CalendarClock, ChartPie, Clock, FileText, RefreshCw, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../components/area';
import { Columns } from '../../../../components/columns';
import { DataTable } from '../../../../components/data-table';
import { periodFilter } from '../../../../components/filters';
import { DateTile } from '../../../../components/date-tile';
import { DonutChart } from '../../../../components/donut-chart';
import { Chip } from '../../../../components/icon-tile';
import { PageHeader } from '../../../../components/page-header';
import { Panel } from '../../../../components/panel';
import { SideList } from '../../../../components/side-list';
import { Stats } from '../../../../components/stats';
import { Tip } from '../../../../components/tip';
import {
  AGREEMENT_KINDS,
  agreementCode,
  hasWarranty,
  renewals,
  situationOf,
  SITUATIONS,
  untilText,
} from '../../../../lib/agreements';
import { OTHERS } from '../../../../lib/chart';
import { formatDate, todayInBrazil } from '../../../../lib/dates';
import { formatReais } from '../../../../lib/money';
import {
  type Agreement,
  type AgreementKind,
  type Company,
  getAgreements,
  getContacts,
} from '../../../../lib/session';
import { periodsOf, shareOf } from '../../../../lib/table';
import { requireWorkspace } from '../../../../lib/workspace';
import { AddAgreement, AgreementActions } from './agreement-forms';

export const metadata: Metadata = { title: 'Contratos e garantias' };

/** Quantas renovações aparecem ao lado da lista. */
const MAX_RENEWALS = 5;

export default async function AgreementsPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader icon={FileText} title="Contratos e garantias" parent={{ label: 'Cadastros' }}>
        O que você combinou com clientes e fornecedores, com os prazos. O sistema avisa 30 dias
        antes de vencer.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Agreements key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Agreements({ company }: { company: Company }) {
  const [agreements, allContacts] = await Promise.all([
    getAgreements(company.id),
    getContacts(company.id),
  ]);
  const today = todayInBrazil();
  const shared = {
    companyId: company.id,
    contacts: allContacts.filter(({ archived }) => !archived),
  };
  const situations = agreements.map((agreement) => situationOf(agreement, today));
  const count = (...wanted: typeof situations) =>
    situations.filter((situation) => wanted.includes(situation)).length;
  const warranties = agreements.filter((agreement) => hasWarranty(agreement, today));
  return (
    <Columns
      layout="list"
      aside={
        <>
          <Renewals agreements={agreements} today={today} />
          <Warranties agreements={warranties} />
          <Tip>
            Anote também a garantia do que você vende ou conserta. Quando o cliente perguntar, a
            data está aqui.
          </Tip>
        </>
      }
    >
      <Stats
        items={[
          {
            label: 'Contratos ativos',
            value: String(count('ativo', 'vencendo')),
            share: shareOf(count('ativo', 'vencendo'), agreements.length),
            icon: FileText,
            tone: 'success',
          },
          {
            label: 'A vencer em 30 dias',
            value: String(count('vencendo')),
            icon: Clock,
            tone: 'warning',
          },
          {
            label: 'Garantias em vigor',
            value: String(warranties.length),
            icon: ShieldCheck,
            tone: 'neutral',
          },
          {
            label: 'Vencidos sem renovar',
            value: String(count('vencido')),
            icon: RefreshCw,
            tone: 'action',
          },
        ]}
      />
      <DataTable
        label="Contratos e garantias"
        searchLabel="Buscar por contrato, nome ou serviço"
        title="description"
        columns={[
          { key: 'number', label: 'Contrato', sorts: true },
          { key: 'description', label: 'O que foi combinado', sorts: true },
          { key: 'contact', label: 'Com quem', sorts: true },
          { key: 'kind', label: 'Tipo', wide: true },
          { key: 'start', label: 'Início', sorts: true, wide: true },
          { key: 'end', label: 'Término', sorts: true },
          { key: 'warranty', label: 'Garantia até', sorts: true, wide: true },
          { key: 'amount', label: 'Valor', sorts: true, numeric: true },
          { key: 'situation', label: 'Situação' },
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
          { key: 'kind', label: 'Tipo', all: 'Todos', options: AGREEMENT_KINDS },
          periodFilter('Início'),
        ]}
        action={<AddAgreement {...shared} today={today} />}
        empty="Nenhum contrato ainda. Cadastre o que você combinou, e o sistema avisa antes de vencer."
        rows={agreements.map((agreement) => {
          const { id, number, contact, party, kind, description } = agreement;
          const { startDate, endDate, warrantyUntil, amount, billing } = agreement;
          const code = agreementCode(agreement);
          const situation = situationOf(agreement, today);
          const { label, tone } = SITUATIONS[situation];
          return {
            id,
            search: [code, contact.name, description, AGREEMENT_KINDS[kind]].join(' '),
            sort: {
              number,
              description,
              contact: contact.name,
              start: startDate,
              end: endDate,
              warranty: warrantyUntil,
              amount: amount === null ? null : Number(amount),
            },
            filters: {
              situation: [situation],
              kind: [kind],
              periodo: periodsOf(startDate, today),
            },
            cells: {
              number: <Chip tone="neutral">{code}</Chip>,
              description,
              contact: (
                <>
                  {contact.name}
                  <span className="block text-xs">
                    {party === 'CUSTOMER' ? 'Cliente' : 'Fornecedor'}
                  </span>
                </>
              ),
              kind: AGREEMENT_KINDS[kind],
              start: formatDate(startDate),
              end: endDate ? formatDate(endDate) : kind === 'WARRANTY' ? null : 'Sem prazo',
              warranty: warrantyUntil && formatDate(warrantyUntil),
              amount: amount && (
                <>
                  {formatReais(amount)}
                  {billing === 'MONTHLY' && <span className="block text-xs">por mês</span>}
                </>
              ),
              situation: (
                <Chip dot tone={tone}>
                  {label}
                </Chip>
              ),
            },
            actions: <AgreementActions {...shared} agreement={agreement} />,
          };
        })}
      />
    </Columns>
  );
}

function Renewals({ agreements, today }: { agreements: Agreement[]; today: string }) {
  return (
    <SideList
      title="Próximas renovações"
      icon={CalendarClock}
      empty="Nenhum contrato com prazo."
      items={renewals(agreements)
        .slice(0, MAX_RENEWALS)
        .map(({ agreement, deadline }) => ({
          id: agreement.id,
          content: (
            <div className="flex items-center gap-3 text-sm wrap-anywhere">
              <DateTile date={deadline} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{agreement.contact.name}</span>
                {agreementCode(agreement)}
              </span>
              <Chip tone={SITUATIONS[situationOf(agreement, today)].tone}>
                {untilText(deadline, today)}
              </Chip>
            </div>
          ),
        }))}
    />
  );
}

/** Quantos tipos têm fatia própria. */
const MAX_KINDS = 4;

/** Só as que valem hoje. */
function Warranties({ agreements }: { agreements: Agreement[] }) {
  const kinds = (Object.keys(AGREEMENT_KINDS) as AgreementKind[])
    .map((kind) => ({
      id: kind as string,
      name: AGREEMENT_KINDS[kind],
      value: agreements.filter((item) => item.kind === kind).length,
    }))
    .filter(({ value }) => value > 0)
    .sort((a, b) => b.value - a.value);
  const rest = kinds.slice(MAX_KINDS).reduce((sum, { value }) => sum + value, 0);
  const slices = [
    ...kinds.slice(0, MAX_KINDS),
    ...(rest > 0 ? [{ id: OTHERS, name: 'Outros', value: rest }] : []),
  ].map((slice) => ({
    ...slice,
    text: `${slice.value} ${slice.value === 1 ? 'garantia' : 'garantias'}`,
  }));
  return (
    <Panel icon={ChartPie} title="Garantias em vigor por tipo">
      {slices.length > 0 ? (
        <DonutChart slices={slices} total={String(agreements.length)} label="Em vigor" />
      ) : (
        <p>Nenhuma garantia em vigor.</p>
      )}
    </Panel>
  );
}
