'use client';

import { useState } from 'react';
import { accumulate, heightOf, scaleOf } from '../lib/chart';
import { chartColor } from './chart-colors';
import { ChartFrame, type Series } from './chart-frame';

interface LineChartProps {
  months: string[];
  series: Series[];
  /** Deixa trocar os valores de cada mês pela soma desde o primeiro. */
  accumulates?: boolean;
}

/** Evolução mês a mês. Aceita valores negativos. */
export function LineChart({ months, series, accumulates = false }: LineChartProps) {
  const [isTotal, setTotal] = useState(false);
  const shown = isTotal
    ? series.map(({ label, values }) => ({
        label,
        // Centavos inteiros: a soma não perde precisão.
        values: accumulate(values.map((value) => Math.round(Number(value) * 100))).map((cents) =>
          (cents / 100).toFixed(2),
        ),
      }))
    : series;
  const scale = scaleOf(shown.flatMap(({ values }) => values.map(Number)));
  const leftOf = (index: number) => ((index + 0.5) / months.length) * 100;
  return (
    <div className="flex flex-col gap-4">
      {accumulates && (
        <div role="group" aria-label="Como somar" className="flex gap-2 self-end">
          {[false, true].map((option) => (
            <button
              key={String(option)}
              type="button"
              aria-pressed={isTotal === option}
              onClick={() => setTotal(option)}
              className="min-h-9 rounded-full border border-primaria/40 px-4 text-sm font-medium text-primaria aria-pressed:border-primaria aria-pressed:bg-primaria aria-pressed:text-white"
            >
              {option ? 'Acumulado' : 'Mensal'}
            </button>
          ))}
        </div>
      )}
      <ChartFrame months={months} series={shown} scale={scale}>
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
        >
          {shown.map(({ label, values }, index) => (
            <polyline
              key={label}
              points={values
                .map((value, at) => `${leftOf(at)},${100 - heightOf(Number(value), scale)}`)
                .join(' ')}
              fill="none"
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              className={chartColor(index).stroke}
            />
          ))}
        </svg>
        {shown.map(({ label, values }, index) =>
          values.map((value, at) => (
            <span
              key={`${label}-${months[at]}`}
              className={`absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full ring-2 ring-white ${chartColor(index).fill}`}
              style={{ left: `${leftOf(at)}%`, bottom: `${heightOf(Number(value), scale)}%` }}
            />
          )),
        )}
      </ChartFrame>
    </div>
  );
}
