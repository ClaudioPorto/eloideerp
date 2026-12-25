import { toAmount, toCents } from './money';
import type { Title } from './session';

/** Quanto falta receber de cada cliente ou fornecedor e quanto falta pagar a ele. */
export function openAmounts(titles: Pick<Title, 'kind' | 'openAmount' | 'contact' | 'card'>[]) {
  const totals = new Map<string, { INCOME: bigint; EXPENSE: bigint }>();
  for (const { kind, openAmount, contact, card } of titles) {
    // A compra no cartão é devida ao cartão.
    if (!contact || card) continue;
    const total = totals.get(contact.id) ?? { INCOME: 0n, EXPENSE: 0n };
    total[kind] += toCents(openAmount);
    totals.set(contact.id, total);
  }
  return new Map(
    [...totals].map(([id, { INCOME, EXPENSE }]) => [
      id,
      { receivable: toAmount(INCOME), payable: toAmount(EXPENSE) },
    ]),
  );
}
