import { describe, expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import { forecastOf, type Replenishment, type Usage } from './forecast.ts';

/** O que saiu em cada dia, do primeiro até hoje. */
function usage(days: number[]): Usage {
  const sum = (values: number[]) => new Prisma.Decimal(values.reduce((a, b) => a + b, 0));
  return {
    total: sum(days),
    squares: sum(days.map((quantity) => quantity ** 2)),
    activeDays: days.filter((quantity) => quantity > 0).length,
    historyDays: days.length,
  };
}

const bought: Replenishment = { whole: true, made: false, deliveryDays: 3 };
const every = (days: number, quantity: number) => Array<number>(days).fill(quantity);
/** Sai uma vez a cada tantos dias. */
const sometimes = (days: number, interval: number, quantity: number) =>
  Array.from({ length: days }, (_, day) => (day % interval === 0 ? quantity : 0));

describe('previsão de estoque', () => {
  it('sem variação, repõe com o que sai até a entrega e cobre mais uma semana', () => {
    expect(forecastOf(usage(every(60, 2)), bought)).toEqual({
      daily: '2',
      historyDays: 60,
      isInitial: false,
      deliveryDays: 3,
      coverDays: 10,
      reorderAt: '6',
      ideal: '20',
    });
  });

  it('o fornecedor que demora pede mais estoque', () => {
    expect(forecastOf(usage(every(60, 2)), { ...bought, deliveryDays: 15 })).toMatchObject({
      coverDays: 30,
      reorderAt: '30',
      ideal: '60',
    });
  });

  it('sem prazo informado, conta uma semana; entrega no mesmo dia conta um dia', () => {
    const of = (deliveryDays: number | null) =>
      forecastOf(usage(every(60, 2)), { ...bought, deliveryDays }).deliveryDays;
    expect([of(null), of(0)]).toEqual([7, 1]);
  });

  it('quanto mais as saídas variam, maior a reserva, que no máximo dobra', () => {
    const steady = forecastOf(usage(every(60, 10)), bought);
    const varied = forecastOf(
      usage(Array.from({ length: 60 }, (_, day) => (day % 2 ? 15 : 5))),
      bought,
    );
    const rare = forecastOf(usage(sometimes(60, 10, 100)), bought);
    expect([steady, varied, rare].map(({ daily }) => daily)).toEqual(['10', '10', '10']);
    // 30 + 1,65 × 5 × √3 = 44,3.
    expect([steady, varied, rare].map(({ reorderAt }) => reorderAt)).toEqual(['30', '45', '60']);
  });

  it('o que sai de vez em quando é comprado para mais tempo', () => {
    expect(forecastOf(usage(sometimes(60, 10, 1)), bought)).toMatchObject({
      coverDays: 23,
      reorderAt: '1',
      ideal: '3',
    });
  });

  it('o que a empresa faz é reposto para poucos dias, com três casas no que se pesa', () => {
    const made = { whole: false, made: true, deliveryDays: 20 };
    expect(forecastOf(usage(every(45, 1.2345)), made)).toMatchObject({
      deliveryDays: 1,
      coverDays: 3,
      reorderAt: '1.235',
      ideal: '3.704',
    });
    expect(forecastOf(usage(sometimes(60, 10, 1)), made).coverDays).toBe(8);
  });

  it('a primeira venda não vira a média de todo dia, e a sugestão é inicial', () => {
    expect(forecastOf(usage([10, 2, 2]), bought)).toMatchObject({
      daily: '2',
      historyDays: 3,
      isInitial: true,
    });
  });
});
