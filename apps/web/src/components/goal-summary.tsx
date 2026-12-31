import { formatReais, sumAmounts } from '../lib/money';
import { goalLines } from '../lib/salary';
import type { DriverGoal } from '../lib/session';
import { formatKm } from '../lib/vehicles';
import { SummaryList, TotalBox } from './summary';

/** A meta do dia, conta por conta. Não aparece sem o salário e os dias. */
export function GoalSummary({ goal }: { goal: DriverGoal }) {
  const { monthlyIncome, daysPerMonth, monthlyBills, dailyMinimum, dailyTarget, driving } = goal;
  if (monthlyIncome === null || dailyMinimum === null || dailyTarget === null) return null;
  return (
    <>
      <SummaryList
        items={[
          ...goalLines(goal),
          ['Precisa sobrar no mês', formatReais(sumAmounts([monthlyBills, monthlyIncome]))],
        ]}
      />
      <TotalBox
        label={`Meta: precisa sobrar por dia, em ${daysPerMonth} dias de trabalho`}
        value={formatReais(dailyTarget)}
      />
      {driving && (
        <p>
          Com {formatReais(driving.cost)} de combustível e desgaste em{' '}
          {formatKm(driving.kilometers)}, faça{' '}
          <strong>{formatReais(driving.revenue)} em corridas por dia</strong>.
        </p>
      )}
      <p className="text-sm">
        Sem o seu salário, só para as contas e os encargos, precisa sobrar{' '}
        {formatReais(dailyMinimum)} por dia. Se uma conta aparece duas vezes, tire de Contas fixas
        ou dos custos do ano do veículo.
      </p>
    </>
  );
}
