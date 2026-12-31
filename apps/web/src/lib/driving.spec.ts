import { expect, it } from 'vitest';
import {
  amountPerKm,
  dayOf,
  dayStatus,
  fuelsOf,
  groupShifts,
  revenuePace,
  splitAmongBills,
  targetGap,
  totalsOf,
  weekOf,
} from './driving';
import { sumAmounts } from './money';
import type { DriverGoal, DriverShift, DriverTrip, RecurringTitle } from './session';

const shift = (data: Partial<DriverShift> = {}): DriverShift => ({
  id: 'turno',
  status: 'CLOSED',
  vehicle: { id: 'gol', name: 'Gol' },
  fuel: 'GASOLINE',
  startedAt: '2026-12-10T12:00:00Z',
  endedAt: '2026-12-10T20:00:00Z',
  startOdometer: 50_000,
  endOdometer: 50_100,
  trips: [],
  revenue: '200.00',
  kilometers: '100',
  emptyKilometers: '20.5',
  costPerKm: '0.72',
  cost: '72.00',
  profit: '128.00',
  leftover: '140.00',
  sale: null,
  ...data,
});

const bill = (description: string, amount: string, day = 5): RecurringTitle => ({
  ...{ id: description, kind: 'EXPENSE', amount, description },
  startDate: `2026-01-${String(day).padStart(2, '0')}`,
  nextDate: '2027-01-05',
  ...{ category: { id: 'c', name: 'Contas' }, contact: null, card: null },
  ...{ installments: null, vehicle: null },
});

const goal: DriverGoal = {
  ...{ monthlyIncome: '3000.00', daysPerMonth: 20, monthlyBills: '2000.00' },
  ...{ dailyMinimum: '100.00', dailyTarget: '250.00' },
  ...{ recurringBills: '2000.00', vehicleBills: [], charges: null, driving: null },
};

// O espaço depois de "R$" é fixo.
const plain = (text: string) => text.replace(/\u00a0/g, ' ');

it('conta o turno no dia em que ele começou no horário de Brasília', () => {
  expect(dayOf(shift({ startedAt: '2026-12-11T01:30:00Z' }))).toBe('2026-12-10');
});

it('leva a meta do dia para o km, a hora e o minuto', () => {
  const day = { revenue: '360.00', kilometers: 150 };
  expect(revenuePace(day, '7.5')).toEqual({ perKm: '2.4', perHour: '48', perMinute: '0.8' });
  expect(revenuePace(day, null)).toEqual({ perKm: '2.4', perHour: null, perMinute: null });
});

it('soma os turnos, também com prejuízo', () => {
  const total = totalsOf([shift(), shift({ revenue: '10.00', leftover: '-5.50', status: 'OPEN' })]);
  expect(total).toMatchObject({
    ...{ shifts: 2, open: 1, revenue: '210.00', leftover: '134.50', spent: '75.50' },
    ...{ kilometers: '200', emptyKilometers: '41' },
  });
});

it('não inventa a sobra se falta o combustível de um veículo', () => {
  const total = totalsOf([shift(), shift({ leftover: null })]);
  expect(total).toMatchObject({ revenue: '400.00', spent: null, leftover: null });
});

it('junta por dia e conta os dias de cada semana', () => {
  const shifts = [
    shift({ startedAt: '2026-12-14T12:00:00Z' }),
    shift({ startedAt: '2026-12-10T22:00:00Z' }),
    shift(),
  ];
  expect(groupShifts(shifts, dayOf).map(({ key, shifts }) => [key, shifts])).toEqual([
    ['2026-12-10', 2],
    ['2026-12-14', 1],
  ]);
  expect(groupShifts(shifts, (item) => weekOf(dayOf(item)))).toMatchObject([
    { key: '2026-12-07', days: 1, shifts: 2 },
    { key: '2026-12-14', days: 1, shifts: 1 },
  ]);
});

it.each([
  ['2026-12-07', '2026-12-07'],
  ['2026-12-13', '2026-12-07'],
  ['2026-12-14', '2026-12-14'],
])('a semana de %s começa em %s', (day, monday) => {
  expect(weekOf(day)).toBe(monday);
});

it.each([
  ['250.00', 'TARGET'],
  ['249.99', 'BILLS'],
  ['100.00', 'BILLS'],
  ['99.99', 'BELOW'],
  ['-1.00', 'BELOW'],
  [null, null],
])('compara a sobra de %s com a meta', (leftover, status) => {
  expect(dayStatus(leftover, goal)).toBe(status);
});

it('não compara sem meta', () => {
  expect(dayStatus('300.00', { ...goal, dailyMinimum: null, dailyTarget: null })).toBeNull();
});

it('diz a distância até a meta', () => {
  expect(plain(targetGap('300.00', '250.00'))).toBe('R$ 50,00 acima');
  expect(plain(targetGap('200.00', '250.00'))).toBe('Faltaram R$ 50,00');
  expect(targetGap('250.00', '250.00')).toBe('Na meta');
});

it('divide na proporção de cada conta', () => {
  const income = { ...bill('Aluguel recebido', '900.00'), kind: 'INCOME' as const };
  const split = splitAmongBills('500.00', [
    bill('Seguro', '250.00', 20),
    bill('Aluguel', '750.00'),
    income,
  ]);
  expect(split.bills).toMatchObject([
    { description: 'Aluguel', day: 5, reserved: '375.00', missing: '375.00' },
    { description: 'Seguro', day: 20, reserved: '125.00', missing: '125.00' },
  ]);
  expect(split).toMatchObject({
    total: '1000.00',
    reserved: '500.00',
    missing: '500.00',
    rest: '0.00',
  });
});

it('não perde centavos na divisão', () => {
  const { bills } = splitAmongBills(
    '100.00',
    ['A', 'B', 'C'].map((name) => bill(name, '100.00')),
  );
  expect(bills.map(({ reserved }) => reserved)).toEqual(['33.34', '33.33', '33.33']);
  expect(sumAmounts(bills.map(({ reserved }) => reserved))).toBe('100.00');
});

it('não reserva mais do que a conta custa', () => {
  const split = splitAmongBills('150.00', [bill('Internet', '100.00')]);
  expect(split.bills).toMatchObject([{ reserved: '100.00', missing: '0.00' }]);
  expect(split.rest).toBe('50.00');
});

it('não divide prejuízo e funciona sem contas', () => {
  const split = splitAmongBills('-20.00', [bill('Internet', '100.00')]);
  expect(split).toMatchObject({ reserved: '0.00', missing: '100.00', rest: '0.00' });
  expect(splitAmongBills('80.00', [])).toMatchObject({ bills: [], total: '0.00', rest: '80.00' });
});

it('mostra os combustíveis usados no turno, a começar pelo padrão', () => {
  const trip = (fuel: DriverTrip['fuel']): DriverTrip => ({
    ...{ id: String(fuel), occurredAt: '2026-12-10T13:00:00Z', amount: '20.00', kilometers: '8' },
    ...{ fuel, cost: null, profit: null },
  });
  expect(fuelsOf(shift())).toEqual(['GASOLINE']);
  expect(fuelsOf(shift({ fuel: null }))).toEqual([]);
  const trips = [trip('GASOLINE'), trip('GAS'), trip('GASOLINE')];
  expect(fuelsOf(shift({ fuel: 'GAS', trips }))).toEqual(['GAS', 'GASOLINE']);
  expect(fuelsOf(shift({ fuel: 'GAS', trips: [trip('GASOLINE')] }))).toEqual(['GASOLINE']);
});

it('a corrida mostra quanto pagou por km, com o meio centavo para o par', () => {
  expect(amountPerKm('32.00', '10')).toBe('3.20');
  expect(amountPerKm('1.00', '8')).toBe('0.12');
  expect(amountPerKm('10.00', '2.5')).toBe('4.00');
});
