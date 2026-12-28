import { addDays, todayInBrazil } from './dates';
import type { Insight } from './insights';
import { formatReais, sumAmounts, toAmount } from './money';
import type { Product } from './session';
import { divideToEven, stockAlert, toParts } from './stock';
import { shareOf } from './table';

/** As duas quantidades têm seis casas; o valor, duas. */
const TO_CENTS = 10n ** 10n;

/** O que há em estoque pelo custo de hoje. Nulo sem estoque ou sem custo; em falta, não vale nada. */
export function stockValue({ stock, costing }: Product): string | null {
  if (stock === null || costing.unit === null) return null;
  const parts = toParts(stock);
  return toAmount(parts <= 0n ? 0n : divideToEven(parts * toParts(costing.unit), TO_CENTS));
}

/** Produtos com estoque que vale algo, do maior valor ao menor. */
export const valuedProducts = (products: Product[]) =>
  products
    .map(({ id, name, ...rest }) => ({
      id,
      name,
      amount: stockValue({ id, name, ...rest }) ?? '0.00',
    }))
    .filter(({ amount }) => Number(amount) > 0)
    .sort((a, b) => Number(b.amount) - Number(a.amount));

export const totalStockValue = (products: Product[]) =>
  sumAmounts(products.map((product) => stockValue(product) ?? '0.00'));

/** A previsão da API olha este mesmo prazo. */
const IDLE_DAYS = 90;

const count = (number: number, one: string, many: string) =>
  number === 1 ? `1 ${one}` : `${number} ${many}`;

/** O que o estoque diz. `products` são os ativos que têm controle de estoque. */
export function stockInsights(products: Product[], now = new Date()): Insight[] {
  const insights: Insight[] = [];
  const stocked = products.filter(({ stock }) => stock !== null);
  if (stocked.length === 0) return insights;
  const alerts = stocked.filter((product) => stockAlert(product) !== null).length;
  insights.push(
    alerts > 0
      ? {
          tone: 'warning',
          text: `${count(alerts, 'produto precisa', 'produtos precisam')} de reposição: ${shareOf(alerts, stocked.length)} do estoque.`,
        }
      : { tone: 'good', text: 'Nenhum produto acabou nem está acabando.' },
  );
  const valued = valuedProducts(stocked);
  const [first] = valued;
  if (first && valued.length > 1) {
    insights.push({
      tone: 'info',
      text: `${first.name} concentra ${shareOf(Number(first.amount), Number(totalStockValue(stocked)))} do valor em estoque.`,
    });
  }
  // Cadastro novo ainda não teve tempo de sair.
  const since = addDays(todayInBrazil(now), -IDLE_DAYS);
  const values = new Set(valued.map(({ id }) => id));
  const idle = stocked.filter(
    ({ id, forecast, createdAt }) =>
      values.has(id) && forecast === null && todayInBrazil(new Date(createdAt)) < since,
  );
  if (idle.length > 0) {
    insights.push({
      tone: 'warning',
      text: `${count(idle.length, 'produto quase não saiu', 'produtos quase não saíram')} nos últimos ${IDLE_DAYS} dias: ${formatReais(totalStockValue(idle))} parados.`,
    });
  }
  const withoutCost = stocked.filter(({ costing }) => costing.unit === null).length;
  if (withoutCost > 0) {
    insights.push({
      tone: 'warning',
      text: `${count(withoutCost, 'produto está', 'produtos estão')} sem custo e ${withoutCost === 1 ? 'fica' : 'ficam'} fora do valor em estoque.`,
    });
  }
  return insights;
}
