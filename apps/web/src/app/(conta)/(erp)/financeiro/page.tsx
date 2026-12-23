import type { Metadata } from 'next';
import Link from 'next/link';
import { linkClass, secondaryButtonClass } from '../../../../components/ui';
import { addMonths, formatDate, formatMonth, isMonth, todayInBrazil } from '../../../../lib/dates';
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
        <>
          <AddEntry
            companyId={company.id}
            accounts={activeAccounts}
            categories={activeCategories}
            today={todayInBrazil()}
          />
          <Link href="/financeiro/cadastros" className={`${linkClass} self-start`}>
            Contas e categorias
          </Link>
        </>
      ) : (
        <div className="flex flex-col items-start gap-4 rounded-lg bg-areia p-6">
          <p>Para lançar receitas e despesas, tenha pelo menos uma conta e uma categoria ativas.</p>
          <Link href="/financeiro/cadastros" className={secondaryButtonClass}>
            Contas e categorias
          </Link>
        </div>
      )}
      <section aria-labelledby="mes" className="flex flex-col gap-4">
        <h2 id="mes" className="text-xl font-semibold first-letter:uppercase">
          {formatMonth(month)}
        </h2>
        <nav aria-label="Meses" className="flex flex-wrap gap-x-6 gap-y-2">
          <MonthLink month={addMonths(month, -1)} />
          <MonthLink month={addMonths(month, 1)} />
        </nav>
        <dl className="grid grid-cols-2 gap-4 rounded-lg bg-areia p-4 wrap-anywhere">
          <div>
            <dt className="text-sm">Recebido</dt>
            <dd className="font-semibold">{formatReais(income)}</dd>
          </div>
          <div>
            <dt className="text-sm">Pago</dt>
            <dd className="font-semibold">{formatReais(expense)}</dd>
          </div>
        </dl>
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

function MonthLink({ month }: { month: string }) {
  if (!isMonth(month)) return null;
  return (
    <Link href={`/financeiro?mes=${month}`} className={linkClass}>
      {formatMonth(month)}
    </Link>
  );
}

function EntryItem({ companyId, entry }: { companyId: string; entry: Entry }) {
  const { id, kind, amount, description, competenceDate, paymentDate, reversal } = entry;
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
      {competenceDate !== paymentDate && (
        <p>
          {isExpense ? 'Compra' : 'Venda'} em {formatDate(competenceDate)}
        </p>
      )}
      {reversal ? (
        <p className="font-medium">Estornado, fora dos totais. Motivo: {reversal.reason}</p>
      ) : (
        <ReverseEntry companyId={companyId} id={id} description={description} />
      )}
    </li>
  );
}
