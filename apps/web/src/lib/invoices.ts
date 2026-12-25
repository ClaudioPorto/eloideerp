import { sumAmounts } from './money';
import type { Card, Entry, Title } from './session';

/** O dia `day` do mês (AAAA-MM), `later` meses depois, ou o último dia, se o mês for mais curto. */
export function dayInMonth(month: string, day: number, later = 0): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(year, number + later, 0)).getUTCDate();
  return new Date(Date.UTC(year, number - 1 + later, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10);
}

type CardDays = Pick<Card, 'closingDay' | 'dueDay'>;

/**
 * Vencimento da fatura em que a compra costuma entrar: a compra feita no dia do fechamento já fica
 * para a seguinte. O banco pode registrar a compra depois; por isso, a tela deixa trocar.
 */
export function invoiceDueDate(purchaseDate: string, { closingDay, dueDay }: CardDays): string {
  const month = purchaseDate.slice(0, 7);
  const closed = purchaseDate >= dayInMonth(month, closingDay);
  return dayInMonth(month, dueDay, (closed ? 1 : 0) + (dueDay > closingDay ? 0 : 1));
}

/** A fatura provável, a anterior e a seguinte. */
export function invoiceChoices(purchaseDate: string, card: CardDays) {
  const expected = invoiceDueDate(purchaseDate, card);
  return {
    expected,
    choices: [-1, 0, 1].map((later) => dayInMonth(expected.slice(0, 7), card.dueDay, later)),
  };
}

/** As compras de um cartão que vencem no mesmo dia, sem as canceladas. */
export interface Invoice {
  id: string;
  kind: 'EXPENSE';
  description: string;
  card: { id: string; name: string };
  dueDate: string;
  amount: string;
  openAmount: string;
  purchases: Title[];
}

/** Troca as compras no cartão pela fatura delas, no lugar da primeira. O resto não muda. */
export function foldInvoices(titles: Title[]): (Title | Invoice)[] {
  const invoices = new Map<string, Title[]>();
  const items: (Title | string)[] = [];
  for (const title of titles) {
    if (!title.card) {
      items.push(title);
    } else if (title.status !== 'CANCELLED') {
      const id = `${title.card.id}:${title.dueDate}`;
      const purchases = invoices.get(id);
      if (purchases) {
        purchases.push(title);
      } else {
        invoices.set(id, [title]);
        items.push(id);
      }
    }
  }
  return items.map((item) => {
    if (typeof item !== 'string') return item;
    const purchases = invoices.get(item)!;
    const { card, dueDate } = purchases[0]!;
    return {
      id: item,
      kind: 'EXPENSE',
      description: `Fatura ${card!.name}`,
      card: card!,
      dueDate,
      amount: sumAmounts(purchases.map(({ amount }) => amount)),
      openAmount: sumAmounts(purchases.map(({ openAmount }) => openAmount)),
      purchases,
    };
  });
}

export const isInvoice = (item: Title | Invoice): item is Invoice => 'purchases' in item;

/** O pagamento de uma fatura inteira: uma saída só, com as compras dentro. */
export interface InvoicePayment extends Pick<
  Entry,
  'id' | 'kind' | 'amount' | 'description' | 'paymentDate' | 'account' | 'reversal'
> {
  card: { id: string; name: string };
  purchases: Entry[];
}

/** Junta os lançamentos de cada fatura paga em um item só, no lugar do primeiro. */
export function foldPayments(entries: Entry[]): (Entry | InvoicePayment)[] {
  const payments = new Map<string, InvoicePayment>();
  const items: (Entry | InvoicePayment)[] = [];
  for (const entry of entries) {
    const { invoicePayment, kind, paymentDate, account, reversal } = entry;
    if (!invoicePayment) {
      items.push(entry);
      continue;
    }
    const { id, card } = invoicePayment;
    let payment = payments.get(id);
    if (!payment) {
      const description = `Fatura ${card.name}`;
      payment = {
        ...{ id, kind, amount: '0.00', description, paymentDate, account, reversal, card },
        purchases: [],
      };
      payments.set(id, payment);
      items.push(payment);
    }
    payment.amount = sumAmounts([payment.amount, entry.amount]);
    payment.purchases.push(entry);
  }
  return items;
}

export const isInvoicePayment = (item: Entry | InvoicePayment): item is InvoicePayment =>
  'purchases' in item;
