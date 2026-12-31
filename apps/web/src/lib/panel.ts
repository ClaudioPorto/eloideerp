import { addDays } from './dates';
import { foldInvoices, foldPayments } from './invoices';
import { subtractAmounts, sumAmounts } from './money';
import type { NoticeGroup } from './notices';
import type { CategoryKind, Entry, OwnerRecord, Title } from './session';

/** Quantos dias o fluxo previsto olha para a frente. */
export const FORECAST_DAYS = 30;

export interface CashForecast {
  receivable: string;
  payable: string;
  /** O que o sistema ainda vai separar para os encargos do dono. */
  toReserve: string;
  /** O de hoje mais o que falta receber, menos o que falta pagar e separar. */
  projected: string;
}

/** O que deve entrar e sair até daqui a 30 dias, contando o que já venceu e continua em aberto. */
export function forecastCash(
  titles: Title[],
  balance: string,
  today: string,
  nextReserve?: OwnerRecord['nextReserve'],
): CashForecast {
  const limit = addDays(today, FORECAST_DAYS);
  const totalOf = (wanted: CategoryKind) =>
    sumAmounts(
      titles
        .filter(({ kind, dueDate }) => kind === wanted && dueDate <= limit)
        .map(({ openAmount }) => openAmount),
    );
  const [receivable, payable] = [totalOf('INCOME'), totalOf('EXPENSE')];
  // `sumAmounts` só aceita valores a partir de zero, e o saldo pode ser negativo.
  const toReserve = nextReserve && nextReserve.date <= limit ? nextReserve.amount : '0.00';
  const missing = subtractAmounts(sumAmounts([payable, toReserve]), receivable);
  return { receivable, payable, toReserve, projected: subtractAmounts(balance, missing) };
}

export interface Movement {
  id: string;
  date: string;
  description: string;
  kind: CategoryKind;
  amount: string;
  situation: 'paid' | 'late' | 'today';
}

/**
 * As mais novas do mês: o que foi pago e o que já devia ter sido. Estornos ficam de fora, e as
 * compras no cartão contam como uma fatura.
 */
export function latestMovements(
  entries: Entry[],
  open: Title[],
  month: string,
  today: string,
  max: number,
): Movement[] {
  const paid = foldPayments(entries)
    .filter(({ reversal }) => !reversal)
    .map(({ id, paymentDate, description, kind, amount }): Movement => ({
      ...{ id, date: paymentDate, description, kind, amount },
      situation: 'paid',
    }));
  const waiting = foldInvoices(open)
    .filter(({ dueDate }) => dueDate.startsWith(month) && dueDate <= today)
    .map(({ id, dueDate, description, kind, openAmount }): Movement => ({
      ...{ id, date: dueDate, description, kind, amount: openAmount },
      situation: dueDate < today ? 'late' : 'today',
    }));
  return [...paid, ...waiting].sort((a, b) => b.date.localeCompare(a.date)).slice(0, max);
}

export interface PendingItem {
  id: string;
  /** Se já passou da hora. */
  isUrgent: boolean;
  text: string;
  href: string;
}

const count = (number: number, one: string, many: string) =>
  number === 1 ? `1 ${one}` : `${number} ${many}`;

/** Contas que vencem hoje ou já venceram. Uma fatura conta uma vez. */
export function duePending(open: Title[], today: string): PendingItem[] {
  const items = foldInvoices(open);
  const pending = (
    id: string,
    wanted: CategoryKind,
    test: (dueDate: string) => boolean,
    text: (number: number) => string,
    isUrgent: boolean,
  ): PendingItem[] => {
    const found = items.filter(({ kind, dueDate }) => kind === wanted && test(dueDate)).length;
    return found > 0 ? [{ id, isUrgent, text: text(found), href: '/financeiro/titulos' }] : [];
  };
  const isLate = (date: string) => date < today;
  const isToday = (date: string) => date === today;
  const bills = (number: number, verb: string) =>
    count(number, `conta a ${verb}`, `contas a ${verb}`);
  return [
    ...pending('pagar-atraso', 'EXPENSE', isLate, (n) => `${bills(n, 'pagar')} em atraso`, true),
    ...pending('receber-atraso', 'INCOME', isLate, (n) => `${bills(n, 'receber')} em atraso`, true),
    ...pending(
      'pagar-hoje',
      'EXPENSE',
      isToday,
      (n) => `${bills(n, 'pagar')} ${n === 1 ? 'vence' : 'vencem'} hoje`,
      true,
    ),
    ...pending(
      'receber-hoje',
      'INCOME',
      isToday,
      (n) => `${bills(n, 'receber')} ${n === 1 ? 'vence' : 'vencem'} hoje`,
      false,
    ),
  ];
}

/** Como o painel resume os avisos de cada grupo do sino. O que não está aqui fica só no sino. */
const NOTICE_TEXTS: Partial<
  Record<NoticeGroup, { one: string; many: string; href: string; isUrgent: boolean }>
> = {
  appointment: {
    one: 'atendimento para cuidar',
    many: 'atendimentos para cuidar',
    href: '/agenda',
    isUrgent: false,
  },
  missing: {
    one: 'produto em falta',
    many: 'produtos em falta',
    href: '/vendas/estoque',
    isUrgent: true,
  },
  low: {
    one: 'produto acabando',
    many: 'produtos acabando',
    href: '/vendas/estoque',
    isUrgent: false,
  },
  production: {
    one: 'produto para fazer',
    many: 'produtos para fazer',
    href: '/vendas/estoque',
    isUrgent: false,
  },
  purchase: {
    one: 'compra para aprovar',
    many: 'compras para aprovar',
    href: '/vendas/compras',
    isUrgent: false,
  },
  late: {
    one: 'compra atrasada',
    many: 'compras atrasadas',
    href: '/vendas/compras',
    isUrgent: true,
  },
  vehicle: {
    one: 'troca para fazer nos veículos',
    many: 'trocas para fazer nos veículos',
    href: '/vendas/veiculos',
    isUrgent: false,
  },
  agreement: {
    one: 'contrato para renovar',
    many: 'contratos para renovar',
    href: '/contratos',
    isUrgent: false,
  },
};

/** Uma linha por grupo de avisos, com quantos há nele. */
export const noticePending = (notices: { group: NoticeGroup }[]): PendingItem[] =>
  (Object.keys(NOTICE_TEXTS) as NoticeGroup[]).flatMap((group) => {
    const { one, many, href, isUrgent } = NOTICE_TEXTS[group]!;
    const found = notices.filter((notice) => notice.group === group).length;
    return found > 0 ? [{ id: group, isUrgent, text: count(found, one, many), href }] : [];
  });
