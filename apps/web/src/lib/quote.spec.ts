import { describe, expect, it } from 'vitest';
import { draftLine, draftTotal, formatQuantity, parseQuantity, quoteText } from './quote';

it('lê e mostra a quantidade com vírgula', () => {
  expect(parseQuantity(' 1,5 ')).toBe('1.5');
  expect(formatQuantity('1.5')).toBe('1,5');
  expect(formatQuantity('1000')).toBe('1000');
  for (const typed of ['', '1.5', '1,2345', '-1', 'dois']) expect(parseQuantity(typed)).toBeNull();
});

describe('total enquanto digita', () => {
  it.each([
    ['1,5', '45,90', '68.85'],
    ['3', '10', '30.00'],
    // Meio centavo vai para o par.
    ['0,5', '0,01', '0.00'],
    ['0,5', '0,03', '0.02'],
    ['1,333', '10', '13.33'],
    ['999999,999', '9999999999999,99', '9999999989999990000.00'],
  ])('%s x %s', (quantity, unitPrice, total) => {
    expect(draftLine({ quantity, unitPrice })).toBe(total);
  });

  it('ignora a linha incompleta e nunca fica negativo', () => {
    const items = [
      { quantity: '2', unitPrice: '10' },
      { quantity: '1', unitPrice: '' },
    ];
    expect(draftLine(items[1]!)).toBeNull();
    expect(draftLine({ quantity: '1', unitPrice: '-5' })).toBeNull();
    expect(draftTotal(items, '')).toBe('20.00');
    expect(draftTotal(items, '2,5')).toBe('17.50');
    expect(draftTotal(items, '30')).toBe('0.00');
  });
});

it('escreve o orçamento em texto', () => {
  const quote = {
    id: '1',
    number: 7,
    status: 'OPEN' as const,
    contact: { id: '2', name: 'Ana Fictícia', document: null },
    issueDate: '2026-01-10',
    validUntil: '2026-01-20',
    discount: '5.00',
    notes: 'Entrega no sábado.',
    items: [
      { productId: null, description: 'Bolo', quantity: '1.5', unitPrice: '40.00', total: '60.00' },
    ],
    total: '55.00',
    vehicle: null,
    result: { cost: '0.00', profit: '0.00', perKm: null, withoutCost: [] },
    sale: null,
  };
  expect(quoteText(quote, 'Loja Fictícia')).toBe(`Orçamento 7 de Loja Fictícia
Para: Ana Fictícia
Data: 10/01/2026

- Bolo: 1,5 x R$ 40,00 = R$ 60,00
Desconto: R$ 5,00
Total: R$ 55,00

Válido até 20/01/2026.

Entrega no sábado.`);
  expect(
    quoteText({ ...quote, discount: '0.00', validUntil: null, notes: null }, 'Loja'),
  ).not.toMatch(/Desconto|Válido/);
});
