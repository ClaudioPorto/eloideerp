import type { Metadata } from 'next';
import Link from 'next/link';
import { Totals } from '../../../../components/totals';
import { linkClass, secondaryButtonClass } from '../../../../components/ui';
import { formatDate, formatMonth, isMonth, todayInBrazil } from '../../../../lib/dates';
import { formatReais } from '../../../../lib/money';
import {
  type Company,
  type Entry,
  getAccounts,
  getCategories,
  getEntries,
} from '../../../../lib/session';
import { requireWorkspace } from '../../../../lib/workspace';
import { AddEntry } from './add-entry';
import { MonthNav } from './month-nav';
import { OwnerOnly } from './owner-only';
import { ReverseEntry } from './reverse-entry';

export const metadata: Metadata = { title: 'Financeiro' };

export default async function FinancialPage({ searchParams }: PageProps<'/financeiro'>) {
  const { companies, isOwner } = await requireWorkspace();
  const { mes } = await searchParams;
  const month = isMonth(mes) ? mes : todayInBrazil().slice(0, 7);
  return (
    <>
      <h1 className="text-3xl font-bold">Financeiro</h1>
      {isOwner ? (
        companies.map((company) => <Month key={company.id} company={company} month={month} />)
      ) : (
        <OwnerOnly />
      )}
    </>
  );
}

async function Month({ company, month }: { company: Company; month: string }) {
  const [accounts, categories, data] = await Promise.all([
    getAccounts(company.id),
    getCategories(company.id),
    getEntries(company.id, month),
  ]);
  const activeAccounts = accounts.filter(({ archived }) => !archived);
  const activeCategories = categories.filter(({ archived }) => !archived);
  const ready = activeAccounts.length > 0 && activeCategories.length > 0;
  const { income = '0.00', expense = '0.00', entries = [] } = data ?? {};

  return (
    <>
      {ready ? (
        <AddEntry
          companyId={company.id}
          accounts={activeAccounts}
          categories={activeCategories}
          today={todayInBrazil()}
        />
      ) : (
        <div className="flex flex-col items-start gap-4 rounded-lg bg-areia p-6">
          <p>Para lançar receitas e despesas, tenha pelo menos uma conta e uma categoria ativas.</p>
          <Link href="/financeiro/cadastros" className={secondaryButtonClass}>
            Contas e categorias
          </Link>
        </div>
      )}
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Link href="/financeiro/titulos" className={linkClass}>
          A pagar e a receber
        </Link>
        <Link href="/financeiro/fluxo" className={linkClass}>
          Fluxo de caixa
        </Link>
        <Link href="/financeiro/resultado" className={linkClass}>
          Resultado
        </Link>
        {ready && (
          <Link href="/financeiro/cadastros" className={linkClass}>
            Contas e categorias
          </Link>
        )}
      </div>
      <section aria-labelledby="mes" className="flex flex-col gap-4">
        <h2 id="mes" className="text-xl font-semibold first-letter:uppercase">
          {formatMonth(month)}
        </h2>
        <MonthNav path="/financeiro" month={month} />
        <Totals items={{ Recebido: income, Pago: expense }} />
        {entries.length > 0 ? (
          <ul className="flex flex-col divide-y divide-areia">
            {entries.map((entry) => (
              <EntryItem key={entry.id} companyId={company.id} entry={entry} />
            ))}
          </ul>
        ) : (
          <p>Nenhum lançamento neste mês.</p>
        )}
      </section>
    </>
  );
}

function EntryItem({ companyId, entry }: { companyId: string; entry: Entry }) {
  const { id, kind, amount, description, competenceDate, paymentDate, titleId, reversal } = entry;
  const isExpense = kind === 'EXPENSE';
  const paid = isExpense ? 'Pago' : 'Recebido';
  return (
    <li className="flex flex-col gap-1 py-4 wrap-anywhere">
      <div className="flex flex-wrap justify-between gap-x-4 font-semibold">
        <h3>{description}</h3>
        <p className={reversal ? 'line-through' : ''}>
          {formatReais(isExpense ? `-${amount}` : amount)}
        </p>
      </div>
      <p>
        {isExpense ? 'Despesa' : 'Receita'}: {entry.category.name}
      </p>
      <p>
        {paid} em {formatDate(paymentDate)}, na conta {entry.account.name}
      </p>
      {titleId && <p>Estava em “A {isExpense ? 'pagar' : 'receber'}”</p>}
      {competenceDate !== paymentDate && (
        <p>
          {isExpense ? 'Compra' : 'Venda'} em {formatDate(competenceDate)}
        </p>
      )}
      {reversal ? (
        <p className="font-medium">Estornado, fora dos totais. Motivo: {reversal.reason}</p>
      ) : (
        <ReverseEntry
          companyId={companyId}
          id={id}
          item={description}
          hint={
            titleId
              ? 'O lançamento sai dos totais, e o valor volta a ficar em aberto.'
              : 'O lançamento sai dos totais e continua na lista.'
          }
        />
      )}
    </li>
  );
}
