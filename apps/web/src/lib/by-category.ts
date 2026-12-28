import { toAmount, toCents } from './money';
import type { Entry } from './session';

/** Quanto saiu em cada categoria, sem o que foi estornado. */
export function spentByCategory(
  entries: Pick<Entry, 'kind' | 'amount' | 'category' | 'reversal'>[],
) {
  const totals = new Map<string, { name: string; cents: bigint }>();
  for (const { kind, amount, category, reversal } of entries) {
    if (kind !== 'EXPENSE' || reversal) continue;
    const cents = (totals.get(category.id)?.cents ?? 0n) + toCents(amount);
    totals.set(category.id, { name: category.name, cents });
  }
  return [...totals].map(([id, { name, cents }]) => ({ id, name, amount: toAmount(cents) }));
}
