import type { Metadata } from 'next';
import Link from 'next/link';
import { Totals } from '../../../../../components/totals';
import { linkClass } from '../../../../../components/ui';
import { formatDate, formatMonth, isMonth, todayInBrazil } from '../../../../../lib/dates';
import { type Balance, type Company, getCashFlow } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { MonthNav } from '../month-nav';
import { OwnerOnly } from '../owner-only';

export const metadata: Metadata = { title: 'Fluxo de caixa' };

const PATH = '/financeiro/fluxo';

export default async function CashFlowPage({ searchParams }: PageProps<'/financeiro/fluxo'>) {
  const { companies, isOwner } = await requireWorkspace();
  const { mes } = await searchParams;
  const month = isMonth(mes) ? mes : todayInBrazil().slice(0, 7);
  return (
    <>
      <Link href="/financeiro" className={`${linkClass} self-start`}>
        Voltar aos lançamentos
      </Link>
      <h1 className="text-3xl font-bold">Fluxo de caixa</h1>
      <p>
        O dinheiro que entrou e saiu das contas, pela data do pagamento. Valores ainda em aberto não
        aparecem aqui.
      </p>
      {isOwner ? (
        companies.map((company) => <CashFlow key={company.id} company={company} month={month} />)
      ) : (
        <OwnerOnly />
      )}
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
          note={
            account.openingDate.startsWith(month)
              ? `O saldo inicial é o de ${formatDate(account.openingDate)}, informado no cadastro da conta.`
              : undefined
          }
        />
      ))}
    </section>
  );
}

interface BalanceItemProps {
  title: string;
  balance: Balance;
  note?: string | undefined;
}

function BalanceItem({ title, balance, note }: BalanceItemProps) {
  const { opening, income, expense, closing } = balance;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold wrap-anywhere">{title}</h3>
      <Totals
        items={{
          'Saldo inicial': opening,
          Entradas: income,
          Saídas: expense,
          'Saldo final': closing,
        }}
      />
      {note && <p className="text-sm">{note}</p>}
    </div>
  );
}
