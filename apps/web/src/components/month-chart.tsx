import { heightOf, scaleOf } from '../lib/chart';
import { chartColor } from './chart-colors';
import { ChartFrame, type Series } from './chart-frame';

interface MonthChartProps {
  months: string[];
  /** Uma ou duas, com valores a partir de zero. */
  series: Series[];
}

/** Barras lado a lado, mês a mês. */
export function MonthChart({ months, series }: MonthChartProps) {
  // Os números só definem a altura das barras; os valores exibidos vêm do texto da API.
  const scale = scaleOf(series.flatMap(({ values }) => values.map(Number)));
  return (
    <ChartFrame months={months} series={series} scale={scale}>
      <div className="absolute inset-0 flex">
        {months.map((month, index) => (
          <div key={month} className="flex flex-1 items-end justify-center gap-0.5">
            {series.map(({ label, values }, position) => (
              <div
                key={label}
                className={`w-1/3 max-w-7 rounded-t ${chartColor(position).fill}`}
                style={{ height: `${heightOf(Number(values[index]), scale)}%` }}
              />
            ))}
          </div>
        ))}
      </div>
    </ChartFrame>
  );
}
