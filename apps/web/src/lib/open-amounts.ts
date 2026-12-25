import type { Title } from './session';

const toCents = (amount: string) => BigInt(amount.replace('.', ''));

function toAmount(cents: bigint): string {
  const digits = cents.toString().padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** Quanto falta receber de cada cliente ou fornecedor e quanto falta pagar a ele. */
export function openAmounts(titles: Pick<Title, 'kind' | 'openAmount' | 'contact'>[]) {
  const totals = new Map<string, { INCOME: bigint; EXPENSE: bigint }>();
  for (const { kind, openAmount, contact } of titles) {
    if (!contact) continue;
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
