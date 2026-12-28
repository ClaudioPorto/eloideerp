import { Scale } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../components/area';
import { AmountTree } from '../../../../../components/amount-tree';
import { PageHeader } from '../../../../../components/page-header';
import { Totals } from '../../../../../components/totals';
import { formatMonth, isMonth, todayInBrazil } from '../../../../../lib/dates';
import { resultItems } from '../../../../../lib/result';
import { type Company, getResult } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { MonthNav } from '../month-nav';

export const metadata: Metadata = { title: 'Resultado' };

const PATH = '/financeiro/resultado';

export default async function ResultPage({ searchParams }: PageProps<'/financeiro/resultado'>) {
  await requireWorkspace();
  const { mes } = await searchParams;
  const month = isMonth(mes) ? mes : todayInBrazil().slice(0, 7);
  return (
    <>
      <PageHeader
        icon={Scale}
        title="Resultado"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      >
        Receitas menos despesas, pela data da venda ou da compra, mesmo que ainda não tenham sido
        pagas. Juros, multas e descontos contam na data do pagamento. Não é o saldo das contas nem o
        faturamento para fins de imposto.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <MonthResult key={company.id} company={company} month={month} />}
      </Area>
    </>
  );
}

async function MonthResult({ company, month }: { company: Company; month: string }) {
  const data = await getResult(company.id, month);
  const { income = '0.00', expense = '0.00', result = '0.00' } = data ?? {};
  const [incomes, expenses] = [resultItems(data, 'INCOME'), resultItems(data, 'EXPENSE')];
  return (
    <section aria-labelledby="mes" className="flex flex-col gap-6">
      <h2 id="mes" className="text-xl font-semibold first-letter:uppercase">
        {formatMonth(month)}
      </h2>
      <MonthNav path={PATH} month={month} />
      <Totals
        items={[
          { label: 'Receitas', value: income, look: 'in' },
          { label: 'Despesas', value: expense, look: 'out' },
          { label: 'Resultado', value: result, look: 'result' },
        ]}
      />
      {incomes.length + expenses.length === 0 && <p>Nenhuma receita ou despesa neste mês.</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {incomes.length > 0 && (
          <AmountTree title="Receitas por categoria" items={incomes} total={income} />
        )}
        {expenses.length > 0 && (
          <AmountTree title="Despesas por categoria" items={expenses} total={expense} />
        )}
      </div>
    </section>
  );
}
