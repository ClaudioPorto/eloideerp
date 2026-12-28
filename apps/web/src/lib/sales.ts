import { addDays, formatMonth } from './dates';
import type { Insight } from './insights';
import { formatReais, subtractAmounts, sumAmounts } from './money';
import type { Quote } from './session';
import { shareOf } from './table';

/** Orçamentos aprovados cuja venda foi em um dos meses (AAAA-MM). */
export const soldIn = (quotes: Quote[], months: string[]): Quote[] =>
  quotes.filter(
    ({ status, sale }) =>
      status === 'APPROVED' && sale !== null && months.includes(sale.date.slice(0, 7)),
  );

export interface SalesTotals {
  count: number;
  total: string;
  cost: string;
  profit: string;
  /** Vendas em que falta o custo de algum item: nelas, o lucro parece maior do que é. */
  withoutCost: number;
}

export function salesTotals(sales: Quote[]): SalesTotals {
  const total = sumAmounts(sales.map((sale) => sale.total));
  const cost = sumAmounts(sales.map(({ result }) => result.cost));
  return {
    count: sales.length,
    total,
    cost,
    profit: subtractAmounts(total, cost),
    withoutCost: sales.filter(({ result }) => result.withoutCost.length > 0).length,
  };
}

/** Valor médio de cada venda. Só para mostrar: o centavo é arredondado. */
export const averageSale = ({ count, total }: SalesTotals): string | null =>
  count === 0 ? null : (Math.round((Number(total) * 100) / count) / 100).toFixed(2);

/** Quantos dos orçamentos já respondidos foram aprovados. Nulo sem nenhuma resposta. */
export function approvalOf(quotes: Quote[]): string | null {
  const approved = quotes.filter(({ status }) => status === 'APPROVED').length;
  const answered = approved + quotes.filter(({ status }) => status === 'DECLINED').length;
  return answered === 0 ? null : shareOf(approved, answered);
}

export interface Ranked {
  id: string;
  name: string;
  /** Em quantas vendas aparece. */
  count: number;
  amount: string;
}

function rank(items: { id: string; name: string; amount: string }[]): Ranked[] {
  const groups = new Map<string, { name: string; amounts: string[] }>();
  for (const { id, name, amount } of items) {
    const group = groups.get(id) ?? { name, amounts: [] };
    group.amounts.push(amount);
    groups.set(id, group);
  }
  return [...groups]
    .map(([id, { name, amounts }]) => ({
      id,
      name,
      count: amounts.length,
      amount: sumAmounts(amounts),
    }))
    .sort((a, b) => Number(b.amount) - Number(a.amount) || a.name.localeCompare(b.name, 'pt-BR'));
}

/** O que mais vendeu, em reais, antes do desconto do orçamento. */
export const topItems = (sales: Quote[]): Ranked[] =>
  rank(
    sales.flatMap(({ items }) =>
      // O mesmo item em duas linhas da mesma venda conta uma vez.
      rank(
        items.map(({ productId, description, total }) => ({
          id: productId ?? description,
          name: description,
          amount: total,
        })),
      ),
    ),
  );

/** Quem mais comprou. */
export const topCustomers = (sales: Quote[]): Ranked[] =>
  rank(sales.map(({ contact, total }) => ({ id: contact.id, name: contact.name, amount: total })));

/** Com quantos dias de antecedência a validade de um orçamento merece aviso. */
const EXPIRES_SOON_DAYS = 7;

interface SalesData {
  /** Todos os orçamentos. */
  quotes: Quote[];
  /** Os meses do gráfico, em ordem. O último é o da tela. */
  months: string[];
  today: string;
}

export function salesInsights({ quotes, months, today }: SalesData): Insight[] {
  const insights: Insight[] = [];
  const sales = soldIn(quotes, months);
  const byMonth = months
    .map((month) => ({ month, total: Number(salesTotals(soldIn(quotes, [month])).total) }))
    .filter(({ total }) => total > 0);
  const best = byMonth.toSorted((a, b) => b.total - a.total)[0];
  if (best && byMonth.length > 1) {
    insights.push(
      best.month === months.at(-1)
        ? { tone: 'good', text: `Este é o melhor dos últimos ${months.length} meses.` }
        : {
            tone: 'info',
            text: `O melhor dos últimos ${months.length} meses foi ${formatMonth(best.month)}: ${formatReais(best.total.toFixed(2))}.`,
          },
    );
  }
  const [item] = topItems(sales);
  if (item) insights.push({ tone: 'info', text: `${item.name} é o que mais traz dinheiro.` });
  const [customer] = topCustomers(sales);
  const { total, withoutCost } = salesTotals(sales);
  if (customer && topCustomers(sales).length > 1) {
    insights.push({
      tone: 'info',
      text: `${customer.name} é quem mais comprou: ${shareOf(Number(customer.amount), Number(total))} das vendas.`,
    });
  }
  const waiting = quotes.filter(({ status }) => status === 'OPEN');
  const expiring = waiting.filter(
    ({ validUntil }) =>
      validUntil && validUntil >= today && validUntil <= addDays(today, EXPIRES_SOON_DAYS),
  );
  if (expiring.length > 0) {
    insights.push({
      tone: 'warning',
      text:
        expiring.length === 1
          ? `1 orçamento perde a validade em até ${EXPIRES_SOON_DAYS} dias. Fale com o cliente.`
          : `${expiring.length} orçamentos perdem a validade em até ${EXPIRES_SOON_DAYS} dias. Fale com os clientes.`,
    });
  }
  if (withoutCost > 0) {
    insights.push({
      tone: 'warning',
      text: `${withoutCost === 1 ? '1 venda tem item' : `${withoutCost} vendas têm itens`} sem custo no cadastro: o lucro parece maior do que é.`,
    });
  }
  return insights;
}
