import {
  ArrowDownRight,
  ArrowUpRight,
  Coins,
  Factory,
  type LucideIcon,
  Scale,
  ShoppingCart,
  Wallet,
  Wrench,
} from 'lucide-react';
import { formatReais } from '../lib/money';
import type { Tone } from './icon-tile';
import { type Stat, Stats } from './stats';

const LOOKS = {
  in: [ArrowUpRight, 'success'],
  out: [ArrowDownRight, 'action'],
  balance: [Wallet, 'neutral'],
  result: [Scale, 'neutral'],
  revenue: [Coins, 'success'],
  commerce: [ShoppingCart, 'neutral'],
  industry: [Factory, 'neutral'],
  service: [Wrench, 'neutral'],
} satisfies Record<string, [LucideIcon, Tone]>;

export interface Total {
  label: string;
  /** Valor no formato da API. */
  value: string;
  note?: string | undefined;
  trend?: Stat['trend'];
  look: keyof typeof LOOKS;
}

/** Totais em reais lado a lado, um por cartão. */
export function Totals({ items }: { items: Total[] }) {
  return (
    <Stats
      items={items.map(({ label, value, note, trend, look }) => {
        const [icon, tone] = LOOKS[look];
        return { label, value: formatReais(value), note, trend, icon, tone };
      })}
    />
  );
}
