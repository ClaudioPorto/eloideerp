import { niceCeiling } from '../lib/chart';
import { formatMonth, formatShortMonth } from '../lib/dates';
import { formatReais } from '../lib/money';
import { linkClass } from './ui';

export interface MonthValues {
  month: string;
  income: string;
  expense: string;
}

const AXIS = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

interface MonthChartProps {
  months: MonthValues[];
  labels?: { income: string; expense: string };
}

/** O que entra e o que sai mês a mês. A tabela logo abaixo traz os mesmos valores. */
export function MonthChart({
  months,
  labels = { income: 'Receitas', expense: 'Despesas' },
}: MonthChartProps) {
  const series = [
    { key: 'income', label: labels.income, fill: 'bg-primaria' },
    { key: 'expense', label: labels.expense, fill: 'bg-destaque' },
  ] as const;
  // Os números só definem a altura das barras; os valores exibidos vêm do texto da API.
  const top = niceCeiling(
    Math.max(...months.flatMap(({ income, expense }) => [Number(income), Number(expense)])),
  );
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-wrap gap-4 text-sm" aria-hidden="true">
        {series.map(({ key, label, fill }) => (
          <li key={key} className="flex items-center gap-2">
            <span className={`size-3 rounded-sm ${fill}`} />
            {label}
          </li>
        ))}
      </ul>
      <div aria-hidden="true" className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
        <div className="flex h-48 flex-col justify-between text-right text-xs">
          {[1, 0.5, 0].map((part) => (
            <span key={part} className="-my-2 leading-4">
              {AXIS.format(top * part)}
            </span>
          ))}
        </div>
        <div className="relative h-48 border-b border-primaria/40">
          <div className="absolute inset-x-0 top-0 border-t border-areia" />
          <div className="absolute inset-x-0 top-1/2 border-t border-areia" />
          <div className="absolute inset-0 flex">
            {months.map(({ month, ...values }) => (
              <div
                key={month}
                className="group relative flex flex-1 items-end justify-center gap-0.5 hover:bg-primaria-claro/50"
              >
                {series.map(({ key, fill }) => (
                  <div
                    key={key}
                    className={`w-1/3 max-w-6 rounded-t ${fill}`}
                    style={{ height: `${Math.max((Number(values[key]) / top) * 100, 0)}%` }}
                  />
                ))}
                <div className="pointer-events-none absolute bottom-full left-1/2 z-10 hidden -translate-x-1/2 translate-y-12 rounded-lg bg-painel px-3 py-2 text-xs whitespace-nowrap text-white shadow-md group-hover:block">
                  <p className="font-semibold">{formatMonth(month)}</p>
                  {series.map(({ key, label }) => (
                    <p key={key}>
                      {label}: {formatReais(values[key])}
                    </p>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="col-start-2 flex pt-2">
          {months.map(({ month }) => (
            <span key={month} className="flex-1 text-center first-letter:uppercase">
              {formatShortMonth(month)}
            </span>
          ))}
        </div>
      </div>
      <details>
        <summary className={`${linkClass} cursor-pointer`}>Ver em tabela</summary>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="border-b border-areia text-left">
              <th scope="col" className="py-2">
                Mês
              </th>
              {series.map(({ key, label }) => (
                <th key={key} scope="col" className="py-2 text-right">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {months.map(({ month, ...values }) => (
              <tr key={month} className="border-b border-areia">
                <th scope="row" className="py-2 text-left font-normal">
                  {formatMonth(month)}
                </th>
                {series.map(({ key }) => (
                  <td key={key} className="py-2 text-right">
                    {formatReais(values[key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
