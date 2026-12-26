import { offerOf, toBuy } from './purchases';
import type { Product } from './session';
import { formatStock, fromParts, toParts } from './stock';
import type { Unit } from './units';

/** As visões da previsão, em dias. */
export const FORECAST_DAYS = [7, 15, 30];

/** O que se conta aparece inteiro, sempre para cima. */
const roundUp = (parts: bigint, unit: Unit) => toBuy(fromParts(parts), unit, undefined);

export interface Outlook {
  days: number;
  /** Quanto deve sair. */
  use: string;
  /** Quanto falta, com o que tem e o que está a caminho. "0" se dá. */
  missing: string;
}

/** Quanto deve sair e faltar em cada prazo. Vazio sem previsão. */
export function outlookOf({ forecast, stock, onOrder, unit }: Product): Outlook[] {
  if (!forecast) return [];
  const has = toParts(stock ?? '0') + toParts(onOrder);
  return FORECAST_DAYS.map((days) => {
    const use = toParts(forecast.daily) * BigInt(days);
    return {
      days,
      use: roundUp(use, unit),
      missing: use > has ? roundUp(use - has, unit) : '0',
    };
  });
}

/** Para quantos dias inteiros o estoque dá, sem o que está a caminho. `null` se não há como saber. */
export function daysLeft({ forecast, stock }: Product): number | null {
  if (!forecast || stock === null) return null;
  const parts = toParts(stock);
  return parts > 0n ? Number(parts / toParts(forecast.daily)) : 0;
}

export const formatDays = (days: number) => `${days} ${days === 1 ? 'dia' : 'dias'}`;

export function formatDaysLeft(product: Product): string | null {
  const days = daysLeft(product);
  if (days === null) return null;
  if (days > 0) return formatDays(days);
  return toParts(product.stock!) > 0n ? 'Menos de 1 dia' : 'Acabou';
}

/** Por que o sistema sugere esses valores, em frases curtas. */
export function reasonsOf(product: Product): string[] {
  const { forecast, unit, recipe, minStock, supplier } = product;
  if (!forecast) return [];
  const { deliveryDays, coverDays, historyDays, isInitial } = forecast;
  const informed = offerOf(product, supplier?.id)?.deliveryDays ?? null;
  const calculated = formatStock(forecast.reorderAt, unit);
  return [
    recipe
      ? 'Você faz este item, então a conta é para repor de um dia para o outro.'
      : informed === null
        ? `Você ainda não informou o prazo do fornecedor, então a conta usa ${formatDays(deliveryDays)}.`
        : `O fornecedor entrega em ${formatDays(deliveryDays)}.`,
    `O ideal dá para cerca de ${formatDays(coverDays)}, com uma folga para os dias em que sai mais.`,
    minStock === null
      ? `O sistema avisa para repor quando chegar a ${calculated}.`
      : `Você escolheu ser avisado em ${formatStock(minStock, unit)}. Pela previsão, seria em ${calculated}.`,
    ...(isInitial
      ? [
          `Sugestão inicial: só há ${formatDays(historyDays)} de uso registrado. Ela melhora conforme você vende e produz.`,
        ]
      : []),
  ];
}
