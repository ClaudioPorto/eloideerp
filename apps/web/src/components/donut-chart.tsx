import { OTHERS, type Share, topShares } from '../lib/chart';
import { formatReais } from '../lib/money';
import { shareOf } from '../lib/table';
import { chartColor, OTHERS_COLOR } from './chart-colors';

/** Raio e largura do anel em um desenho de 100 por 100. */
const RADIUS = 40;
const THICKNESS = 17;
const LENGTH = 2 * Math.PI * RADIUS;
/** Espaço branco entre as fatias. */
const GAP = 1.4;

export const sliceColor = (id: string, index: number) =>
  id === OTHERS ? OTHERS_COLOR : chartColor(index);

export interface Slice {
  id: string;
  name: string;
  value: number;
  /** O valor por extenso. */
  text: string;
}

interface DonutProps {
  slices: Slice[];
  /** O que aparece no meio. */
  total: string;
  label?: string;
}

/** Só o anel, com o total no meio. O nome e o valor de cada fatia ficam escritos ao lado. */
export function Donut({ slices, total, label = 'Total' }: DonutProps) {
  const sum = totalOf(slices);
  const isSingle = slices.filter(({ value }) => value > 0).length === 1;
  return (
    <div aria-hidden="true" className="relative size-36 shrink-0 @sm:size-44">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        {slices.map(({ id, name, value, text }, index) => {
          // Uma situação sem nada não tem fatia, mas guarda a cor dela.
          if (value === 0) return null;
          const length = (value / sum) * LENGTH;
          const offset = (totalOf(slices.slice(0, index)) / sum) * LENGTH;
          // Sozinha, a fatia fecha o anel; as muito pequenas continuam visíveis.
          const drawn = isSingle ? LENGTH : Math.max(length - GAP, 0.8);
          return (
            <circle
              key={id}
              cx={50}
              cy={50}
              r={RADIUS}
              fill="none"
              strokeWidth={THICKNESS}
              strokeDasharray={`${drawn} ${LENGTH - drawn}`}
              strokeDashoffset={-offset}
              className={`${sliceColor(id, index).stroke} transition-opacity hover:opacity-80`}
            >
              <title>{`${name}: ${text} (${shareOf(value, sum)})`}</title>
            </circle>
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="max-w-24 text-xs font-bold @sm:max-w-28 @sm:text-sm wrap-anywhere">
          {total}
        </span>
        <span className="text-xs">{label}</span>
      </div>
    </div>
  );
}

const totalOf = (slices: Slice[]) => slices.reduce((sum, { value }) => sum + value, 0);

/** Partes de um todo, com o valor e a porcentagem de cada uma. No máximo cinco fatias. */
export function DonutChart(props: DonutProps) {
  const { slices } = props;
  const sum = totalOf(slices);
  return (
    <div className="@container">
      <div className="flex flex-col items-center gap-x-4 gap-y-4 @2xs:flex-row @sm:gap-x-6">
        <Donut {...props} />
        <dl className="flex w-full min-w-0 flex-1 flex-col divide-y divide-areia text-sm">
          {slices.map(({ id, name, value, text }, index) => (
            <div key={id} className="grid grid-cols-[1fr_auto] items-center gap-x-2 py-1.5">
              <dt className="flex min-w-0 items-center gap-2.5 wrap-anywhere">
                <span
                  aria-hidden="true"
                  className={`size-3 shrink-0 rounded-full ${sliceColor(id, index).fill}`}
                />
                <span className="min-w-0">{name}</span>
              </dt>
              <dd className="col-start-1 pl-5.5 text-xs">{text}</dd>
              <dd className="col-start-2 row-span-2 row-start-1 font-semibold">
                {shareOf(value, sum)}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

/** Rosca de valores em reais: os maiores e, juntos, os outros. */
export const AmountDonut = ({ items, total }: { items: Share[]; total: string }) => (
  <DonutChart slices={toSlices(topShares(items))} total={formatReais(total)} />
);

/** O número só define o tamanho da fatia; o valor exibido vem do texto da API. */
export const toSlices = (shares: Share[]): Slice[] =>
  shares.map(({ id, name, amount }) => ({
    id,
    name,
    value: Number(amount),
    text: formatReais(amount),
  }));
