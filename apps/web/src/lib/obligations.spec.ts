import { expect, it } from 'vitest';
import { byUrgency, doneWord, dueOrToday, obligationName } from './obligations';
import type { Obligation } from './session';

it('dá nome à obrigação pelo período', () => {
  expect(obligationName({ obligation: 'DAS', period: '2026-12-01' })).toBe(
    'DAS de dezembro de 2026',
  );
  expect(obligationName({ obligation: 'DASN_SIMEI', period: '2026-01-01' })).toBe(
    'Declaração anual de 2026',
  );
});

const item = (dueDate: string, status: Obligation['status']) => ({ dueDate, status }) as Obligation;

it('põe as vencidas primeiro, e as registradas por último, da mais nova à mais antiga', () => {
  const sorted = byUrgency([
    item('2026-01-20', 'DONE'),
    item('2026-02-20', 'DONE'),
    item('2026-03-20', 'PAST_DUE'),
    item('2026-04-20', 'PAST_DUE'),
    item('2026-05-20', 'PENDING'),
  ]);
  expect(sorted.map(({ dueDate }) => dueDate.slice(5, 7))).toEqual(['03', '04', '05', '02', '01']);
});

it('diz paga ou entregue conforme o que foi escolhido', () => {
  const das = { obligation: 'DAS' } as const;
  const declaration = { obligation: 'DASN_SIMEI' } as const;
  expect(doneWord([das])).toBe('paga');
  expect(doneWord([das, das])).toBe('pagas');
  expect(doneWord([declaration])).toBe('entregue');
  expect(doneWord([declaration, das])).toBe('pagas ou entregues');
});

it('o dia sugerido é o do vencimento, sem passar de hoje', () => {
  expect(dueOrToday({ dueDate: '2026-01-20' }, '2026-02-01')).toBe('2026-01-20');
  expect(dueOrToday({ dueDate: '2026-02-20' }, '2026-02-01')).toBe('2026-02-01');
});
