import { expect, it } from 'vitest';
import type { Customer, Subscription } from './session';
import { isOpen, monthlyRevenue, priceText, situationOf } from './subscriptions';

const subscription = (data: Partial<Subscription> = {}): Subscription => ({
  plan: 'Mensal',
  status: 'ACTIVE',
  price: '49.90',
  interval: 'MONTH',
  currentPeriodEnd: '2027-02-01T12:00:00.000Z',
  cancelAt: null,
  startedAt: '2027-01-01T12:00:00.000Z',
  ...data,
});

const customer = (data: Partial<Customer> = {}): Customer => ({
  id: 'c1',
  createdAt: '2027-01-01T12:00:00.000Z',
  owner: null,
  company: null,
  license: null,
  subscription: null,
  deletionRequestedAt: null,
  ...data,
});

const license = (origin: 'INITIAL' | 'MANUAL' | 'SUBSCRIPTION', validTo: string | null = null) => ({
  origin,
  capabilities: [],
  validFrom: '2027-01-01T12:00:00.000Z',
  validTo,
});

it('resume como cada cliente usa o sistema', () => {
  const situation = (data: Partial<Customer>) => situationOf(customer(data));
  expect(situation({})).toBe('bloqueado');
  expect(situation({ license: license('INITIAL') })).toBe('livre');
  expect(situation({ license: license('INITIAL', '2027-04-01T03:00:00.000Z') })).toBe('teste');
  const paid = license('SUBSCRIPTION');
  expect(situation({ license: paid, subscription: subscription() })).toBe('assinante');
  const late = subscription({ status: 'PAST_DUE' });
  expect(situation({ license: paid, subscription: late })).toBe('atrasado');
  // A licença dada à mão vale mais do que uma assinatura que já acabou.
  const ended = subscription({ status: 'CANCELED' });
  expect(situation({ license: license('MANUAL'), subscription: ended })).toBe('manual');
});

it('soma a receita do mês, com um doze avos das anuais e sem quem não paga', () => {
  const of = (data: Partial<Subscription>) => customer({ subscription: subscription(data) });
  expect(monthlyRevenue([])).toBe('0.00');
  expect(
    monthlyRevenue([
      of({}),
      of({ status: 'PAST_DUE' }),
      of({ price: '479.00', interval: 'YEAR' }),
      of({ status: 'TRIALING' }),
      of({ status: 'CANCELED' }),
      customer(),
    ]),
  ).toBe('139.71');
});

it('diz o preço com a frequência e se a assinatura ainda existe', () => {
  expect(priceText({ price: '479.00', interval: 'YEAR' }).replace(/\s/g, ' ')).toBe(
    'R$ 479,00 por ano',
  );
  expect(isOpen(null)).toBe(false);
  expect(isOpen(subscription({ status: 'UNPAID' }))).toBe(true);
  expect(isOpen(subscription({ status: 'CANCELED' }))).toBe(false);
});
