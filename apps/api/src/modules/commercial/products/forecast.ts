import { Prisma } from '../../../generated/prisma/client.ts';
import type { TenantTransaction } from '../../../shared/database/database.service.ts';
import {
  addDays,
  daysBetween,
  fromDbDate,
  todayInBrazil,
} from '../../../shared/time/civil-date.ts';

/** Quanto do passado conta. O que saiu antes disso já não diz o que vai sair. */
const WINDOW_DAYS = 90;
/** Com menos que isso, a sugestão ainda é inicial. */
const ENOUGH_DAYS = 30;
/** Uma venda isolada não é um hábito: antes disso, não há previsão. */
const LEAST_ACTIVE_DAYS = 3;
/** Uma primeira venda grande não vira a média de todo dia. */
const LEAST_DAYS = 7;
/** Prazo de entrega de quem não o informou. */
const USUAL_DELIVERY_DAYS = 7;
/** O que a própria empresa faz fica pronto de um dia para o outro. */
const PRODUCTION_DAYS = 1;
/** De quanto em quanto tempo repor, no mínimo e no máximo. O que se faz pode estragar. */
const BUYING_CYCLE = { least: 7, most: 30 };
const MAKING_CYCLE = { least: 1, most: 7 };
/** Desvios que a reserva cobre: em cerca de 95% das vezes, não falta. */
const SAFETY = 1.65;

/** O que saiu de um produto na janela, por venda ou por ser insumo. */
export interface Usage {
  total: Prisma.Decimal;
  /** Soma dos quadrados do que saiu em cada dia. */
  squares: Prisma.Decimal;
  /** Dias em que saiu algo. */
  activeDays: number;
  /** Dias desde a primeira saída, no máximo os da janela. */
  historyDays: number;
}

export interface Replenishment {
  /** Se é contado em unidades inteiras. */
  whole: boolean;
  /** Se a empresa faz, em vez de comprar. */
  made: boolean;
  /** Prazo do fornecedor principal, se informado. */
  deliveryDays: number | null;
}

/**
 * Quando repor e até quanto, calculado para cada produto:
 * - repor ao chegar ao que sai até a entrega, mais uma reserva pela variação das saídas, que no
 *   máximo dobra esse valor;
 * - repor até cobrir também o intervalo até a compra seguinte, maior para o que sai de vez em quando
 *   e para o fornecedor que demora.
 */
export function forecastOf(
  { total, squares, activeDays, historyDays }: Usage,
  { whole, made, deliveryDays: informed }: Replenishment,
) {
  const days = Math.max(historyDays, LEAST_DAYS);
  const daily = total.div(days);
  const deliveryDays = made ? PRODUCTION_DAYS : Math.max(informed ?? USUAL_DELIVERY_DAYS, 1);
  const untilDelivery = daily.mul(deliveryDays);
  const variance = Prisma.Decimal.max(squares.div(days).minus(daily.mul(daily)), 0);
  const reserve = Prisma.Decimal.min(variance.mul(deliveryDays).sqrt().mul(SAFETY), untilDelivery);
  const { least, most } = made ? MAKING_CYCLE : BUYING_CYCLE;
  const cycle = Math.min(Math.max(Math.ceil((2 * days) / activeDays), deliveryDays, least), most);
  const roundUp = (quantity: Prisma.Decimal) =>
    quantity.toDecimalPlaces(whole ? 0 : 3, Prisma.Decimal.ROUND_UP);
  const reorderAt = roundUp(untilDelivery.plus(reserve));
  return {
    daily: daily.toDecimalPlaces(6, Prisma.Decimal.ROUND_UP).toFixed(),
    historyDays,
    isInitial: historyDays < ENOUGH_DAYS,
    deliveryDays,
    coverDays: deliveryDays + cycle,
    reorderAt: reorderAt.toFixed(),
    ideal: reorderAt.plus(roundUp(daily.mul(cycle))).toFixed(),
  };
}

export type Forecast = ReturnType<typeof forecastOf>;

interface UsageRow {
  product_id: string;
  first_day: Date;
  total: Prisma.Decimal;
  squares: Prisma.Decimal;
  active_days: number;
}

/**
 * O que saiu de cada produto. Em uma venda vale o maior entre o vendido e o que baixou do estoque:
 * o que foi feito na hora não baixa pronto, e o insumo só aparece na baixa. Produção desfeita, perda
 * e contagem não são uso. Fica de fora quem não
 * teve saída na janela em dias suficientes.
 */
export async function usageOf(tx: TenantTransaction, tenantId: string, ids: string[]) {
  const today = todayInBrazil();
  const from = addDays(today, 1 - WINDOW_DAYS);
  const rows = await tx.$queryRaw<UsageRow[]>`
    WITH sold AS (
      SELECT i.product_id, q.id AS quote_id, q.sale_date AS day, i.quantity AS sold, 0 AS moved
      FROM quote_item i
      JOIN quote q ON q.tenant_id = i.tenant_id AND q.id = i.quote_id
      WHERE i.tenant_id = ${tenantId}::uuid AND i.product_id = ANY(${ids}::uuid[])
        AND q.sale_date IS NOT NULL
      UNION ALL
      SELECT m.product_id, q.id, q.sale_date, 0, -m.quantity
      FROM stock_movement m
      JOIN quote q ON q.tenant_id = m.tenant_id AND q.id = m.quote_id
      WHERE m.tenant_id = ${tenantId}::uuid AND m.product_id = ANY(${ids}::uuid[])
        AND q.sale_date IS NOT NULL
    ), used AS (
      SELECT product_id, day, GREATEST(SUM(sold), SUM(moved)) AS quantity
      FROM sold
      GROUP BY product_id, quote_id, day
      UNION ALL
      SELECT m.product_id, (m.created_at AT TIME ZONE 'America/Sao_Paulo')::date, -m.quantity
      FROM stock_movement m
      JOIN production p ON p.tenant_id = m.tenant_id AND p.id = m.production_id
      WHERE m.tenant_id = ${tenantId}::uuid AND m.product_id = ANY(${ids}::uuid[])
        AND m.quantity < 0 AND p.reversed_at IS NULL
    ), daily AS (
      SELECT product_id, day, SUM(quantity) AS quantity
      FROM used
      WHERE quantity > 0 AND day <= ${today}::date
      GROUP BY product_id, day
    )
    SELECT product_id, MIN(day) AS first_day,
      SUM(quantity) FILTER (WHERE day >= ${from}::date) AS total,
      SUM(quantity * quantity) FILTER (WHERE day >= ${from}::date) AS squares,
      (COUNT(*) FILTER (WHERE day >= ${from}::date))::int AS active_days
    FROM daily
    GROUP BY product_id
    HAVING COUNT(*) FILTER (WHERE day >= ${from}::date) >= ${LEAST_ACTIVE_DAYS}`;
  return new Map(
    rows.map(({ product_id, first_day, total, squares, active_days }): [string, Usage] => [
      product_id,
      {
        total,
        squares,
        activeDays: active_days,
        historyDays: Math.min(daysBetween(fromDbDate(first_day), today) + 1, WINDOW_DAYS),
      },
    ]),
  );
}
