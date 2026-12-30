import { heightOf, scaleOf } from '../lib/chart';
import { formatDate } from '../lib/dates';
import { chartColor } from './chart-colors';
import { ChartFrame, type Series } from './chart-frame';

interface DayChartProps {
  /** AAAA-MM-DD, do primeiro para o último. */
  days: string[];
  bars: Series;
  /** Uma linha reta sobre as barras, como a meta. */
  line?: { label: string; value: string } | undefined;
}

const NAMES = {
  column: 'Dia',
  long: formatDate,
  short: (day: string) => String(Number(day.slice(8))),
};

/** Uma barra por dia, comparada com um valor. Aceita valores negativos. */
export function DayChart({ days, bars, line }: DayChartProps) {
  const values = bars.values.map(Number);
  const scale = scaleOf(line ? [...values, Number(line.value)] : values);
  const series = line ? [bars, { label: line.label, values: days.map(() => line.value) }] : [bars];
  const zero = heightOf(0, scale);
  return (
    <ChartFrame months={days} names={NAMES} series={series} scale={scale}>
      <div className="absolute inset-0 flex">
        {values.map((value, index) => {
          const height = heightOf(value, scale);
          return (
            <div key={days[index]} className="relative flex-1">
              <div
                className={`absolute left-1/2 w-3/5 max-w-7 -translate-x-1/2 ${value < 0 ? 'rounded-b' : 'rounded-t'} ${chartColor(0).fill}`}
                style={{
                  bottom: `${Math.min(zero, height)}%`,
                  height: `${Math.abs(height - zero)}%`,
                }}
              />
            </div>
          );
        })}
      </div>
      {line && (
        <div
          className={`absolute inset-x-0 h-0.5 translate-y-1/2 ${chartColor(1).fill}`}
          style={{ bottom: `${heightOf(Number(line.value), scale)}%` }}
        />
      )}
    </ChartFrame>
  );
}
