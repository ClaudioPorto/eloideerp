import { expect, it } from 'vitest';
import { duePending, forecastCash, latestMovements, noticePending } from './panel';
import type { Entry, Title } from './session';

const TODAY = '2026-12-28';

const title = (id: string, kind: Title['kind'], dueDate: string, openAmount: string, change = {}) =>
  ({
    ...{ id, kind, dueDate, openAmount, amount: openAmount, description: id },
    ...{ status: 'OPEN', card: null, ...change },
  }) as Title;

const TITLES = [
  title('Aluguel', 'EXPENSE', '2027-01-05', '900.00'),
  title('Luz', 'EXPENSE', TODAY, '100.00'),
  title('Bolo', 'INCOME', '2026-12-20', '250.50'),
  title('Festa', 'INCOME', '2027-01-27', '49.50'),
  title('Longe', 'INCOME', '2027-01-28', '5000.00'),
];

it('prevê o saldo em 30 dias, com o que já venceu', () => {
  expect(forecastCash(TITLES, '200.00', TODAY)).toEqual({
    ...{ receivable: '300.00', payable: '1000.00', projected: '-500.00', toReserve: '0.00' },
  });
  expect(forecastCash([], '-20.00', TODAY).projected).toBe('-20.00');
});

it('junta o que foi pago e o que já devia ter sido, do mais novo ao mais antigo', () => {
  const entry = (id: string, paymentDate: string, reversal: Entry['reversal'] = null) =>
    ({
      ...{ id, kind: 'INCOME', amount: '10.00', description: id, paymentDate, reversal },
      invoicePayment: null,
    }) as Entry;
  const entries = [
    entry('Doce', '2026-12-26'),
    entry('Estornado', '2026-12-27', { reason: 'Erro' } as Entry['reversal']),
  ];
  const found = latestMovements(entries, TITLES, '2026-12', TODAY, 5);
  expect(found.map(({ id, situation }) => [id, situation])).toEqual([
    ['Luz', 'today'],
    ['Doce', 'paid'],
    ['Bolo', 'late'],
  ]);
  expect(latestMovements(entries, TITLES, '2026-12', TODAY, 1)).toHaveLength(1);
});

it('conta o que venceu e vence hoje, com cada fatura uma vez', () => {
  const card = { card: { id: 'c', name: 'Azul' } };
  const pending = duePending(
    [
      ...TITLES,
      title('Compra 1', 'EXPENSE', TODAY, '10.00', card),
      title('Compra 2', 'EXPENSE', TODAY, '20.00', card),
    ],
    TODAY,
  );
  expect(pending.map(({ text }) => text)).toEqual([
    '1 conta a receber em atraso',
    '2 contas a pagar vencem hoje',
  ]);
});

it('resume os avisos por grupo', () => {
  const notices = (['low', 'low', 'agreement', 'registry'] as const).map((group) => ({ group }));
  expect(noticePending(notices).map(({ text }) => text)).toEqual([
    '2 produtos acabando',
    '1 contrato para renovar',
  ]);
});
