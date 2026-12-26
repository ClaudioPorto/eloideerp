import { ArrowRightLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { DataTable, type Row } from '../../../../../components/data-table';
import { choicesOf } from '../../../../../components/filters';
import { Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { secondaryButtonClass } from '../../../../../components/ui';
import { formatDate, formatMonth, isMonth, todayInBrazil } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import { type Company, getAccounts, getTransfers, type Transfer } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { Note } from '../labels';
import { MonthNav } from '../month-nav';
import { ReverseMovement } from '../reverse-movement';
import { AddTransfer } from './add-transfer';

export const metadata: Metadata = { title: 'Transferências' };

const PATH = '/financeiro/transferencias';

export default async function TransfersPage({
  searchParams,
}: PageProps<'/financeiro/transferencias'>) {
  await requireWorkspace();
  const { mes } = await searchParams;
  const month = isMonth(mes) ? mes : todayInBrazil().slice(0, 7);
  return (
    <>
      <PageHeader
        icon={ArrowRightLeft}
        title="Transferências"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      >
        Registre aqui o dinheiro que passou de uma conta sua para outra, como um depósito do caixa
        no banco. Não conta como receita, despesa nem faturamento. O EloideERP só registra: não
        movimenta o seu banco.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Transfers key={company.id} company={company} month={month} />}
      </Area>
    </>
  );
}

async function Transfers({ company, month }: { company: Company; month: string }) {
  const [accounts, data] = await Promise.all([
    getAccounts(company.id),
    getTransfers(company.id, month),
  ]);
  const transfers = data ?? [];
  const active = accounts.filter(({ archived }) => !archived);
  return (
    <>
      {active.length > 1 ? (
        <AddTransfer companyId={company.id} accounts={active} today={todayInBrazil()} />
      ) : (
        <div className="flex flex-col items-start gap-4 rounded-2xl bg-areia p-6">
          <p>Para transferir, tenha pelo menos duas contas ativas.</p>
          <Link href="/financeiro/cadastros" className={secondaryButtonClass}>
            Cadastrar caixa ou banco
          </Link>
        </div>
      )}
      <section aria-labelledby="mes" className="flex flex-col gap-4">
        <h2 id="mes" className="text-xl font-semibold first-letter:uppercase">
          {formatMonth(month)}
        </h2>
        <MonthNav path={PATH} month={month} />
        <DataTable
          key={month}
          label="Transferências"
          searchLabel="Buscar por conta ou valor"
          title="accounts"
          columns={[
            { key: 'date', label: 'Data', sorts: true },
            { key: 'accounts', label: 'De onde para onde', sorts: true },
            { key: 'amount', label: 'Valor', sorts: true, numeric: true },
            { key: 'status', label: 'Situação' },
          ]}
          filters={[
            {
              key: 'account',
              label: 'Conta',
              all: 'Todas',
              options: choicesOf(transfers.flatMap(({ from, to }) => [from, to])),
            },
          ]}
          empty="Nenhuma transferência neste mês."
          rows={transfers.map((transfer) => transferRow(company.id, transfer))}
        />
      </section>
    </>
  );
}

function transferRow(companyId: string, transfer: Transfer): Row {
  const { id, from, to, amount, transferDate, reversal } = transfer;
  const accounts = `De ${from.name} para ${to.name}`;
  return {
    id,
    search: `${accounts} ${formatReais(amount)}`,
    sort: { date: transferDate, accounts, amount: Number(amount) },
    filters: { account: [from.id, to.id] },
    cells: {
      date: formatDate(transferDate),
      accounts: (
        <>
          {accounts}
          {reversal && <Note>{`Motivo: ${reversal.reason}`}</Note>}
        </>
      ),
      amount: <span className={reversal ? 'line-through' : ''}>{formatReais(amount)}</span>,
      status: (
        <Chip dot tone={reversal ? 'neutral' : 'success'}>
          {reversal ? 'Estornada' : 'Registrada'}
        </Chip>
      ),
    },
    actions: !reversal && (
      <ReverseMovement
        companyId={companyId}
        movement="financial-transfers"
        id={id}
        item={`${formatReais(amount)}, de ${from.name} para ${to.name}`}
        hint="O valor volta para a conta de origem, e a transferência continua na lista."
      />
    ),
  };
}
