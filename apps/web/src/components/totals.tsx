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
import { IconTile, type Tone } from './icon-tile';
import { cardClass } from './ui';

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
  look: keyof typeof LOOKS;
}

/** Totais lado a lado, um por cartão. */
export function Totals({ items }: { items: Total[] }) {
  return (
    <dl
      className={`grid gap-4 ${items.length === 3 ? 'md:grid-cols-3' : 'sm:grid-cols-2'} ${items.length === 4 ? 'min-[90rem]:grid-cols-4' : ''}`}
    >
      {items.map(({ label, value, look }) => {
        const [icon, tone] = LOOKS[look];
        return (
          <div key={label} className={`${cardClass} relative pl-20 wrap-anywhere`}>
            <dt className="text-sm">{label}</dt>
            <dd className="text-xl font-bold">
              <span className="absolute top-5 left-5">
                <IconTile icon={icon} tone={tone} />
              </span>
              {formatReais(value)}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
