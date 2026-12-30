import type { ReactNode } from 'react';
import type { Scale } from '../lib/chart';
import { formatMonth, formatShortMonth } from '../lib/dates';
import { formatReais } from '../lib/money';
import { chartColor } from './chart-colors';
import { linkClass } from './ui';

/** Um valor por mês ou por dia, em reais, no formato da API. */
export interface Series {
  label: string;
  values: string[];
}

const AXIS = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

/** Como escrever cada ponto do gráfico. */
export interface PointNames {
  /** Título da coluna na tabela. */
  column: string;
  long: (point: string) => string;
  short: (point: string) => string;
}

const MONTHS: PointNames = { column: 'Mês', long: formatMonth, short: formatShortMonth };

interface ChartFrameProps {
  /** Os pontos, da esquerda para a direita. São meses, a não ser que `names` diga outra coisa. */
  months: string[];
  names?: PointNames;
  series: Series[];
  scale: Scale;
  /** As barras ou linhas, em uma área que vai de `scale.low` a `scale.high`. */
  children: ReactNode;
}

/** Eixos, legenda, valores ao passar o mouse e a tabela com os mesmos números. */
export function ChartFrame({ months, names = MONTHS, series, scale, children }: ChartFrameProps) {
  const { ticks } = scale;
  return (
    <div className="flex flex-col gap-4">
      {series.length > 1 && (
        <ul className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm" aria-hidden="true">
          {series.map(({ label }, index) => (
            <li key={label} className="flex items-center gap-2">
              <span className={`size-3 rounded-full ${chartColor(index).fill}`} />
              {label}
            </li>
          ))}
        </ul>
      )}
      <div aria-hidden="true" className="@container grid grid-cols-[auto_1fr] gap-x-3 pt-2">
        <div className="flex h-52 flex-col justify-between text-right text-xs">
          {ticks.map((tick) => (
            <span key={tick} className="-my-2 leading-4">
              {AXIS.format(tick)}
            </span>
          ))}
        </div>
        <div className="relative h-52">
          <div className="absolute inset-0 flex flex-col justify-between">
            {ticks.map((tick) => (
              <span
                key={tick}
                className={`-mb-px border-t ${tick === 0 ? 'border-primaria/50' : 'border-areia'}`}
              />
            ))}
          </div>
          {children}
          <div className="absolute inset-0 flex">
            {months.map((month, index) => (
              <div key={month} className="group relative flex-1 hover:bg-primaria/10">
                <div
                  className={`pointer-events-none absolute top-2 z-10 hidden rounded-lg bg-painel px-3 py-2 text-xs whitespace-nowrap text-white shadow-md group-hover:block ${
                    index < months.length / 2 ? 'left-0' : 'right-0'
                  }`}
                >
                  <p className="font-semibold first-letter:uppercase">{names.long(month)}</p>
                  {series.map(({ label, values }) => (
                    <p key={label}>
                      {label}: {formatReais(values[index]!)}
                    </p>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="col-start-2 flex pt-2">
          {months.map((month, index) => (
            <span
              key={month}
              // Doze nomes não cabem em um painel estreito: aparece um sim, outro não.
              className={`flex-1 text-center first-letter:uppercase ${
                months.length > 6
                  ? `w-0 text-xs ${index % 2 ? '@max-md:invisible' : ''}`
                  : 'text-sm'
              }`}
            >
              {names.short(month)}
            </span>
          ))}
        </div>
      </div>
      <details>
        <summary className={`${linkClass} cursor-pointer text-sm`}>Ver em tabela</summary>
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Valores do gráfico">
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="border-b border-areia text-left">
                <th scope="col" className="py-2">
                  {names.column}
                </th>
                {series.map(({ label }) => (
                  <th key={label} scope="col" className="py-2 pl-3 text-right">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {months.map((month, index) => (
                <tr key={month} className="border-b border-areia">
                  <th scope="row" className="py-2 text-left font-normal">
                    {names.long(month)}
                  </th>
                  {series.map(({ label, values }) => (
                    <td key={label} className="py-2 pl-3 text-right whitespace-nowrap">
                      {formatReais(values[index]!)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
