import { ArrowDown, ArrowUp, type LucideIcon } from 'lucide-react';
import type { Trend } from '../lib/trend';
import { IconTile, type Tone } from './icon-tile';
import { cardClass } from './ui';

export interface Stat {
  label: string;
  value: string;
  /** Parte do total, como "84,7%". */
  share?: string;
  /** O que explica o número, embaixo dele. */
  note?: string | undefined;
  /** Quanto mudou, e desde quando: "mês anterior". */
  trend?: { change: Trend | undefined; previousLabel: string } | undefined;
  /** Quanto de um limite já foi usado, de 0 a 100. O texto ao lado diz o mesmo. */
  progress?: number;
  icon: LucideIcon;
  tone: Tone;
}

/** Resumo no alto da tela, um número por cartão. */
export function Stats({ items }: { items: Stat[] }) {
  // Quatro lado a lado só cabem com menos folga até a tela ficar larga.
  const isTight = items.length === 4;
  return (
    <dl
      className={`grid gap-3 sm:gap-4 ${items.length === 3 ? 'md:grid-cols-3' : 'grid-cols-2'} ${isTight ? 'xl:grid-cols-4' : ''}`}
    >
      {items.map(({ label, value, share, note, trend, progress, icon, tone }) => (
        <div
          key={label}
          className={`${cardClass} relative p-4 wrap-anywhere sm:p-5 sm:pl-20 ${isTight ? 'xl:max-[90rem]:pr-3 xl:max-[90rem]:pl-17' : ''}`}
        >
          <dt className="text-sm">{label}</dt>
          <dd
            className={`flex flex-wrap items-baseline justify-between gap-x-3 text-lg font-bold sm:text-xl ${isTight ? 'xl:max-[90rem]:text-lg' : ''}`}
          >
            <span
              className={`absolute top-5 left-5 hidden sm:block ${isTight ? 'xl:max-[90rem]:left-4' : ''}`}
            >
              <IconTile icon={icon} tone={tone} />
            </span>
            {value}
            {share && <span className="text-sm font-medium">{share}</span>}
          </dd>
          {progress !== undefined && (
            <dd aria-hidden="true" className="my-1.5 h-2 overflow-hidden rounded-full bg-areia">
              <div
                className="h-full rounded-full bg-grafico-2"
                style={{ width: `${Math.min(progress, 100)}%` }}
              />
            </dd>
          )}
          {trend?.change && <TrendLine {...trend} change={trend.change} />}
          {note && <dd className="text-sm">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** A seta repete o sinal; a cor só diz se é bom ou ruim. */
function TrendLine({ change, previousLabel }: { change: Trend; previousLabel: string }) {
  const { direction, text, isGood } = change;
  const Arrow = direction === 'up' ? ArrowUp : ArrowDown;
  const color = isGood === null ? '' : isGood ? 'text-sucesso' : 'text-acao';
  return (
    <dd className="flex flex-wrap items-center gap-x-1.5 text-sm">
      <span className={`inline-flex items-center gap-0.5 font-semibold ${color}`}>
        {direction !== 'same' && <Arrow aria-hidden="true" className="size-4" />}
        {text}
      </span>
      <span>vs. {previousLabel}</span>
    </dd>
  );
}
