import { revenuePace } from '../lib/driving';
import { formatReais, sumAmounts } from '../lib/money';
import { formatHours } from '../lib/profit';
import { goalLines } from '../lib/salary';
import type { DriverGoal } from '../lib/session';
import { formatKm } from '../lib/vehicles';
import { SummaryList, TotalBox } from './summary';

interface GoalSummaryProps {
  goal: DriverGoal;
  /** Horas de trabalho por dia. Sem elas, não há valor por hora. */
  hoursPerDay?: string | null;
}

/** A meta do dia, conta por conta. Não aparece sem o salário e os dias. */
export function GoalSummary({ goal, hoursPerDay = null }: GoalSummaryProps) {
  const { monthlyIncome, daysPerMonth, monthlyBills, dailyMinimum, dailyTarget, driving } = goal;
  if (monthlyIncome === null || dailyMinimum === null || dailyTarget === null) return null;
  const month: [string, string][] = [
    ...goalLines(goal),
    ['Total para pagar no mês', formatReais(sumAmounts([monthlyBills, monthlyIncome]))],
  ];
  if (!driving) {
    return (
      <>
        <SummaryList items={month} />
        <TotalBox
          label={`Meta: precisa sobrar por dia, em ${daysPerMonth} dias de trabalho`}
          value={formatReais(dailyTarget)}
        />
        {goal.vehicleBills.length > 0 && (
          <p>
            Para ver quanto faturar por dia, informe no veículo o combustível e quantos km roda por
            dia.
          </p>
        )}
        <p className="text-sm">
          Sem o seu salário, só para as contas e os encargos, precisa sobrar{' '}
          {formatReais(dailyMinimum)} por dia. {REPEATED}
        </p>
      </>
    );
  }
  const { perKm, perHour, perMinute } = revenuePace(driving, hoursPerDay);
  return (
    <>
      <SummaryList items={month} />
      <SummaryList
        items={[
          [`Esse total, dividido por ${daysPerMonth} dias`, formatReais(dailyTarget)],
          [
            `Combustível e desgaste de um dia, em ${formatKm(driving.kilometers)}`,
            formatReais(driving.cost),
          ],
        ]}
      />
      <TotalBox label="Meta: fature por dia" value={formatReais(driving.revenue)} />
      <SummaryList
        items={[
          ['Por km rodado', formatReais(perKm)],
          ...(perHour && perMinute && hoursPerDay
            ? ([
                [`Por hora, em ${formatHours(hoursPerDay)} por dia`, formatReais(perHour)],
                ['Por minuto', formatReais(perMinute)],
              ] satisfies [string, string][])
            : []),
        ]}
      />
      <p>
        Faturando <strong>{formatReais(driving.revenue)} por dia</strong> em {daysPerMonth} dias,
        com {formatKm(driving.kilometers)} por dia, você paga o combustível e todas as contas acima.
      </p>
      <p className="text-sm">
        Sem o seu salário, só para as contas e os encargos, fature{' '}
        {formatReais(sumAmounts([dailyMinimum, driving.cost]))} por dia. {REPEATED}
      </p>
    </>
  );
}

const REPEATED =
  'Se uma conta aparece duas vezes, tire de Contas fixas ou dos custos do ano do veículo.';
