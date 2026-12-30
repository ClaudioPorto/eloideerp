import { describe, expect, it } from 'vitest';
import {
  agendaPath,
  appointmentNotices,
  clashes,
  confirmationLink,
  formatDayAndMonth,
  formatWeekday,
  hourAfter,
  hoursOf,
  placeDay,
  upcoming,
  weekOf,
} from './agenda';
import type { Appointment } from './session';

const TODAY = '2026-12-28';

const appointment = (start: string, end: string, data: Partial<Appointment> = {}): Appointment => ({
  id: `${start}-${end}`,
  contact: { id: 'ana', name: 'Ana' },
  title: 'Visita',
  date: TODAY,
  start,
  end,
  collaborator: null,
  assignee: null,
  place: null,
  notes: null,
  status: 'PENDING',
  amount: null,
  commissionPaid: false,
  ...data,
});

describe('semana', () => {
  it.each(['2026-12-28', '2026-12-31', '2027-01-03'])('de %s começa na segunda', (date) => {
    const week = weekOf(date);
    expect(week).toHaveLength(7);
    expect([week[0], week[6]]).toEqual(['2026-12-28', '2027-01-03']);
  });

  it('escreve o dia de forma curta', () => {
    expect(formatWeekday(TODAY)).toBe('seg');
    expect(formatDayAndMonth(TODAY)).toBe('28 de dez');
  });

  it('o quadro cresce para caber o que está fora do horário comercial', () => {
    expect(hoursOf([])).toEqual({ first: 8, last: 18 });
    expect(hoursOf([appointment('06:30', '07:00'), appointment('19:00', '20:15')])).toEqual({
      first: 6,
      last: 21,
    });
  });

  it('põe lado a lado só os que se cruzam', () => {
    const day = [
      appointment('09:00', '11:00'),
      appointment('10:00', '10:30'),
      appointment('10:30', '12:00'),
      appointment('12:00', '13:00'),
    ];
    expect(
      placeDay(day, 8).map(({ top, height, lane, lanes }) => [top, height, lane, lanes]),
    ).toEqual([
      [1, 2, 0, 2],
      [2, 0.5, 1, 2],
      [2.5, 1.5, 1, 2],
      [4, 1, 0, 1],
    ]);
  });
});

it('sugere uma hora de duração sem passar da meia-noite', () => {
  expect(hourAfter('09:30')).toBe('10:30');
  expect(hourAfter('23:30')).toBe('23:59');
});

it('aponta só o horário que cruza outro do mesmo colaborador', () => {
  const [bia, caio] = [
    { id: 'bia', name: 'Bia' },
    { id: 'caio', name: 'Caio' },
  ];
  const clash = appointment('10:30', '11:30', { collaborator: bia });
  const items = [
    appointment('08:00', '12:00'),
    appointment('09:00', '11:00', { collaborator: bia }),
    appointment('09:30', '10:00', { collaborator: bia, status: 'CANCELLED' }),
    appointment('10:00', '11:00', { collaborator: caio }),
    clash,
    appointment('11:30', '12:00', { collaborator: bia }),
    appointment('10:00', '11:00', { collaborator: caio, date: '2026-12-29' }),
  ];
  expect(clashes(items, TODAY)).toEqual([clash]);
  expect(clashes(items, '2026-12-29')).toEqual([]);
});

it('leva à agenda de todos ou de um colaborador', () => {
  expect(agendaPath(TODAY)).toBe('/agenda?semana=2026-12-28');
  expect(agendaPath(TODAY, 'bia')).toBe('/agenda?semana=2026-12-28&colaborador=bia');
});

it('os próximos não incluem o que já terminou nem o cancelado', () => {
  const items = [
    appointment('08:00', '09:00'),
    appointment('09:00', '11:00'),
    appointment('14:00', '15:00', { status: 'CANCELLED' }),
    appointment('08:00', '09:00', { date: '2026-12-29', status: 'CONFIRMED' }),
  ];
  expect(upcoming(items, TODAY, '10:00')).toEqual([items[1], items[3]]);
});

it('avisa o que falta confirmar até amanhã e o que passou sem resposta', () => {
  const notices = appointmentNotices(
    [
      appointment('09:00', '10:00', { date: '2026-12-20', status: 'CONFIRMED', contact: null }),
      appointment('09:00', '10:00', { date: '2026-12-21', status: 'DONE' }),
      appointment('09:00', '10:00'),
      appointment('11:00', '12:00', { status: 'CONFIRMED' }),
      appointment('09:00', '10:00', { date: '2026-12-29' }),
      appointment('09:00', '10:00', { date: '2026-12-30' }),
    ],
    TODAY,
  );
  expect(notices.map(({ title, text, href }) => [title, text, href])).toEqual([
    ['Visita, Ana', 'Hoje, às 09:00. Falta confirmar.', '/agenda?semana=2026-12-28'],
    ['Visita, Ana', 'Amanhã, às 09:00. Falta confirmar.', '/agenda?semana=2026-12-29'],
    ['Visita', 'Era em 20/12/2026. Diga se aconteceu.', '/agenda?semana=2026-12-20'],
  ]);
});

it('pede a confirmação pelo WhatsApp só para celular', () => {
  const item = appointment('09:00', '10:00', { place: 'Rua Fictícia, 10' });
  const link = new URL(confirmationLink(item, '51991234567')!);
  expect(link.pathname).toBe('/5551991234567');
  expect(link.searchParams.get('text')).toBe(
    'Olá, Ana! Posso confirmar: Visita, dia 28/12/2026, às 09:00? Local: Rua Fictícia, 10.',
  );
  const withBia = { ...item, place: null, collaborator: { id: 'bia', name: 'Bia' } };
  expect(new URL(confirmationLink(withBia, '51991234567')!).searchParams.get('text')).toBe(
    'Olá, Ana! Posso confirmar: Visita, dia 28/12/2026, às 09:00, com Bia?',
  );
  expect(confirmationLink(item, '5133334444')).toBeNull();
  expect(confirmationLink(item, null)).toBeNull();
  expect(confirmationLink({ ...item, contact: null }, '51991234567')).toBeNull();
});
