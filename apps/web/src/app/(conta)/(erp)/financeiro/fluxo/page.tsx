import { ArrowLeftRight } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../components/area';
import { PageHeader } from '../../../../../components/page-header';
import { Totals } from '../../../../../components/totals';
import { formatDate, formatMonth, isMonth, todayInBrazil } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import {
  type AccountBalance,
  type Balance,
  type Company,
  getCashFlow,
} from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { MonthNav } from '../month-nav';

export const metadata: Metadata = { title: 'Fluxo de caixa' };

const PATH = '/financeiro/fluxo';

export default async function CashFlowPage({ searchParams }: PageProps<'/financeiro/fluxo'>) {
  await requireWorkspace();
  const { mes } = await searchParams;
  const month = isMonth(mes) ? mes : todayInBrazil().slice(0, 7);
  return (
    <>
      <PageHeader
        icon={ArrowLeftRight}
        title="Fluxo de caixa"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      >
        O dinheiro que entrou e saiu das contas, pela data do pagamento. Valores ainda em aberto não
        aparecem aqui, e transferências entre as suas contas não são entradas nem saídas.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <CashFlow key={company.id} company={company} month={month} />}
      </Area>
    </>
  );
}

async function CashFlow({ company, month }: { company: Company; month: string }) {
  const { accounts = [], total } = (await getCashFlow(company.id, month)) ?? {};
  return (
    <section aria-labelledby="mes" className="flex flex-col gap-6">
      <h2 id="mes" className="text-xl font-semibold first-letter:uppercase">
        {formatMonth(month)}
      </h2>
      <MonthNav path={PATH} month={month} />
      {accounts.length === 0 && <p>Nenhuma conta tinha saldo inicial até este mês.</p>}
      {total && accounts.length > 1 && <BalanceItem title="Todas as contas" balance={total} />}
      {accounts.map((account) => (
        <BalanceItem
          key={account.id}
          title={account.name}
          balance={account}
          notes={accountNotes(account, month)}
        />
      ))}
    </section>
  );
}

/** O que explica o saldo da conta além das entradas e saídas. */
function accountNotes(
  { openingDate, transferredIn, transferredOut }: AccountBalance,
  month: string,
) {
  const notes: string[] = [];
  if (openingDate.startsWith(month)) {
    notes.push(
      `O saldo inicial é o de ${formatDate(openingDate)}, informado no cadastro da conta.`,
    );
  }
  if (transferredIn !== '0.00')
    notes.push(`Recebeu ${formatReais(transferredIn)} de outras contas.`);
  if (transferredOut !== '0.00')
    notes.push(`Enviou ${formatReais(transferredOut)} a outras contas.`);
  return notes;
}

interface BalanceItemProps {
  title: string;
  balance: Balance;
  notes?: string[];
}

function BalanceItem({ title, balance, notes = [] }: BalanceItemProps) {
  const { opening, income, expense, closing } = balance;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold wrap-anywhere">{title}</h3>
      <Totals
        items={[
          { label: 'Saldo inicial', value: opening, look: 'balance' },
          { label: 'Entradas', value: income, look: 'in' },
          { label: 'Saídas', value: expense, look: 'out' },
          { label: 'Saldo final', value: closing, look: 'balance' },
        ]}
      />
      {notes.map((note) => (
        <p key={note} className="text-sm">
          {note}
        </p>
      ))}
    </div>
  );
}
