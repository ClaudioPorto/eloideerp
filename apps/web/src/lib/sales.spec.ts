import { expect, it } from 'vitest';
import {
  approvalOf,
  averageSale,
  salesInsights,
  salesTotals,
  soldIn,
  topCustomers,
  topItems,
} from './sales';
import type { Quote } from './session';

let number = 0;
const quote = (change: {
  status?: Quote['status'];
  date?: string;
  who?: string;
  items?: [name: string, total: string][];
  cost?: string;
  withoutCost?: string[];
  validUntil?: string;
}): Quote => {
  const {
    status = 'APPROVED',
    date = '2026-12-10',
    who = 'Ana',
    items = [],
    cost = '0.00',
  } = change;
  number += 1;
  return {
    id: `quote-${number}`,
    number,
    status,
    contact: { id: who, name: who, document: null },
    issueDate: date,
    validUntil: change.validUntil ?? null,
    discount: '0.00',
    notes: null,
    vehicle: null,
    items: items.map(([description, total]) => ({
      ...{ description, productId: description, quantity: '1', unitPrice: total, total },
    })),
    total: items.reduce((sum, [, total]) => sum + Number(total), 0).toFixed(2),
    result: { cost, profit: '0.00', perKm: null, withoutCost: change.withoutCost ?? [] },
    sale: status === 'APPROVED' ? { entryId: 'entry', titleId: null, date } : null,
  };
};

const SALES = [
  quote({
    items: [
      ['Bolo', '100.00'],
      ['Bolo', '50.00'],
      ['Entrega', '10.00'],
    ],
    cost: '60.00',
  }),
  quote({ who: 'Bia', items: [['Torta', '80.00']], date: '2026-12-20' }),
  quote({ who: 'Bia', items: [['Bolo', '100.01']], date: '2026-11-02', withoutCost: ['Bolo'] }),
];

it('soma as vendas de cada mês, com o custo', () => {
  const totals = salesTotals(soldIn(SALES, ['2026-12']));
  expect(totals).toEqual({
    ...{ count: 2, total: '240.00', cost: '60.00', profit: '180.00', withoutCost: 0 },
  });
  expect(averageSale(totals)).toBe('120.00');
  expect(averageSale(salesTotals([]))).toBeNull();
});

it('ordena o que mais vendeu e quem mais comprou', () => {
  expect(topItems(SALES)).toEqual([
    { id: 'Bolo', name: 'Bolo', count: 2, amount: '250.01' },
    { id: 'Torta', name: 'Torta', count: 1, amount: '80.00' },
    { id: 'Entrega', name: 'Entrega', count: 1, amount: '10.00' },
  ]);
  expect(topCustomers(SALES).map(({ name, amount }) => [name, amount])).toEqual([
    ['Bia', '180.01'],
    ['Ana', '160.00'],
  ]);
});

it('conta a aprovação só entre os respondidos', () => {
  expect(approvalOf([quote({ status: 'OPEN' })])).toBeNull();
  expect(approvalOf([...SALES, quote({ status: 'DECLINED' }), quote({ status: 'OPEN' })])).toBe(
    '75%',
  );
});

it('analisa as vendas e avisa do que está para vencer e do que não tem custo', () => {
  const waiting = quote({ status: 'OPEN', validUntil: '2026-12-30' });
  const late = quote({ status: 'OPEN', validUntil: '2026-12-01' });
  const texts = salesInsights({
    quotes: [...SALES, waiting, late],
    months: ['2026-11', '2026-12'],
    today: '2026-12-28',
  }).map(({ text }) => text);
  expect(texts).toEqual([
    'Este é o melhor dos últimos 2 meses.',
    'Bolo é o que mais traz dinheiro.',
    'Bia é quem mais comprou: 52,9% das vendas.',
    '1 orçamento perde a validade em até 7 dias. Fale com o cliente.',
    '1 venda tem item sem custo no cadastro: o lucro parece maior do que é.',
  ]);
  expect(salesInsights({ quotes: [], months: ['2026-12'], today: '2026-12-28' })).toEqual([]);
});
