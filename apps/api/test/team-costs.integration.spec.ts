import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { addDays, todayInBrazil } from '../src/shared/time/civil-date.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());
afterEach(() => vi.useRealTimers());

interface Costs {
  regime: string;
  items: { collaboratorId: string; total: string }[];
}

/** Só a data muda: os prazos do servidor continuam no relógio de verdade. */
const setToday = (date: string) =>
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${date}T15:00:00Z`) });

async function owner() {
  const person = await new Person(test).join();
  const { companyId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async (path: string, body: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(body).expect(status)).body as { id: string };
  const { id: categoryId } = await post('financial-categories', {
    ...{ name: 'Pessoal', kind: 'EXPENSE' },
  });
  return {
    ...{ person, base, post },
    hire: (name: string, data: object) =>
      post('contacts', {
        ...{ name, isCustomer: false, isSupplier: false, isCollaborator: true, ...data },
      }),
    pay: (contactId: string, amount: string) =>
      post('recurring-titles', {
        ...{ id: randomUUID(), categoryId, contactId, amount, description: 'Salário' },
        startDate: todayInBrazil(),
      }),
    serve: (collaboratorId: string, amount: string, date: string) =>
      post('appointments', {
        ...{ id: randomUUID(), title: 'Corte', collaboratorId, status: 'DONE', amount, date },
        ...{ start: '09:00', end: '10:00' },
      }),
    costs: async () => (await person.http.get(`${base}/team-costs`).expect(200)).body as Costs,
  };
}

it('MEI: salário com encargos, terceiro só com a comissão e aluguel de espaço fora', async () => {
  setToday('2027-01-15');
  const me = await owner();
  const ana = await me.hire('Ana', { bond: 'EMPLOYEE' });
  const { id: salary } = await me.pay(ana.id, '1743');
  const bia = await me.hire('Bia', { bond: 'COMMISSION', commissionRate: '40' });
  // Conta fixa com um terceiro não é salário.
  await me.pay(bia.id, '500');
  await me.serve(bia.id, '100', '2027-01-15');
  await me.serve(bia.id, '80', addDays('2027-01-15', -29));
  await me.serve(bia.id, '900', addDays('2027-01-15', -30));
  await me.hire('Caio', { bond: 'SPACE_RENTAL', rentedSpace: 'Cadeira' });
  await me.hire('Dora', {});
  expect(await me.costs()).toMatchObject({
    ...{ regime: 'MEI', employees: 1, maxEmployees: 2, next: null },
    rule: { minimumWage: '1743.00', fgtsPercent: '8', employerPercent: '3' },
    items: [
      {
        ...{ collaboratorId: ana.id, bond: 'EMPLOYEE', salary: '1743.00', commission: '0.00' },
        ...{ thirteenth: '145.25', vacationBonus: '48.42', fgts: '154.93' },
        ...{ socialSecurity: '58.10', total: '2149.70' },
      },
      {
        ...{ collaboratorId: bia.id, bond: 'COMMISSION', salary: '0.00', commission: '72.00' },
        ...{ fgts: '0.00', socialSecurity: '0.00', total: '72.00' },
      },
    ],
  });
  await me.post(`recurring-titles/${salary}/end`, {}, 200);
  expect((await me.costs()).items[0]).toMatchObject({ salary: '0.00', total: '0.00' });
  await me.person.http.patch(`${me.base}/contacts/${ana.id}`).send({ archived: true }).expect(200);
  expect((await me.costs()).items).toHaveLength(1);
});

it('a regra muda na virada do ano, com aviso antes', async () => {
  setToday('2026-12-30');
  expect(await (await owner()).costs()).toMatchObject({
    ...{ maxEmployees: 1, rule: { minimumWage: '1621.00' } },
    next: { from: '2027-01-01', minimumWage: '1743.00' },
  });
  setToday('2026-10-15');
  expect(await (await owner()).costs()).toMatchObject({ next: null });
});

it('no Simples o INSS da empresa já está no DAS; em outro regime, não calcula', async () => {
  const me = await owner();
  const ana = await me.hire('Ana', { bond: 'EMPLOYEE', commissionRate: '10' });
  await me.pay(ana.id, '3500');
  await me.serve(ana.id, '1000', todayInBrazil());
  const change = (validFrom: string, data: object) =>
    me.person.http
      .post(`${me.base}/profiles`)
      .send({ validFrom, legalNature: '2062', size: 'ME', framework: 'ME', ...data })
      .expect(201);
  await change(addDays(todayInBrazil(), -1), { taxRegime: 'SIMPLES_NACIONAL' });
  expect(await me.costs()).toMatchObject({
    ...{ regime: 'SIMPLES', maxEmployees: null, rule: { employerPercent: '0' } },
    items: [{ commission: '100.00', fgts: '320.00', socialSecurity: '0.00', total: '4320.00' }],
  });
  await change(todayInBrazil(), { framework: 'NONE', taxRegime: 'LUCRO_PRESUMIDO' });
  expect(await me.costs()).toMatchObject({ regime: 'UNSUPPORTED', items: [] });
});
