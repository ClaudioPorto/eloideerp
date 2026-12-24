import type { Metadata } from 'next';
import Link from 'next/link';
import { Totals } from '../../../../../components/totals';
import { linkClass } from '../../../../../components/ui';
import { formatMonth, isMonth, todayInBrazil } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import { type Company, getResult, type Result } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { MonthNav } from '../month-nav';
import { OwnerOnly } from '../owner-only';

export const metadata: Metadata = { title: 'Resultado' };

const PATH = '/financeiro/resultado';

export default async function ResultPage({ searchParams }: PageProps<'/financeiro/resultado'>) {
  const { companies, isOwner } = await requireWorkspace();
  const { mes } = await searchParams;
  const month = isMonth(mes) ? mes : todayInBrazil().slice(0, 7);
  return (
    <>
      <Link href="/financeiro" className={`${linkClass} self-start`}>
        Voltar aos lançamentos
      </Link>
      <h1 className="text-3xl font-bold">Resultado</h1>
      <p>
        Receitas menos despesas, pela data da venda ou da compra, mesmo que ainda não tenham sido
        pagas. Não é o saldo das contas nem o faturamento para fins de imposto.
      </p>
      {isOwner ? (
        companies.map((company) => <MonthResult key={company.id} company={company} month={month} />)
      ) : (
        <OwnerOnly />
      )}
    </>
  );
}

async function MonthResult({ company, month }: { company: Company; month: string }) {
  const data = await getResult(company.id, month);
  const { income = '0.00', expense = '0.00', result = '0.00', categories = [] } = data ?? {};
  return (
    <section aria-labelledby="mes" className="flex flex-col gap-6">
      <h2 id="mes" className="text-xl font-semibold first-letter:uppercase">
        {formatMonth(month)}
      </h2>
      <MonthNav path={PATH} month={month} />
      <Totals items={{ Receitas: income, Despesas: expense, Resultado: result }} />
      {categories.length === 0 && <p>Nenhuma receita ou despesa neste mês.</p>}
      <Categories
        title="Receitas por categoria"
        items={categories.filter(({ kind }) => kind === 'INCOME')}
      />
      <Categories
        title="Despesas por categoria"
        items={categories.filter(({ kind }) => kind === 'EXPENSE')}
      />
    </section>
  );
}

function Categories({ title, items }: { title: string; items: Result['categories'] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold">{title}</h3>
      <dl className="flex flex-col divide-y divide-areia">
        {items.map(({ id, name, amount }) => (
          <div key={id} className="flex flex-wrap justify-between gap-x-4 py-2 wrap-anywhere">
            <dt>{name}</dt>
            <dd>{formatReais(amount)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
