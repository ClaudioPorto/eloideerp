import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());
afterEach(() => vi.useRealTimers());

const PLAN = {
  ...{ workAs: 'MEI', desiredPay: '3300.00', workExpenses: '200.00' },
  ...{ daysPerMonth: 22, hoursPerDay: '7.5' },
};

/** Só a data muda: os prazos do servidor continuam no relógio de verdade. */
async function owner(date: string) {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${date}T15:00:00Z`) });
  const person = await new Person(test).join();
  const { companyId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const contact = (id: string, body: object) =>
    person.http.patch(`${base}/contacts/${id}`).send(body).expect(200);
  return {
    ...{ person, base, contact },
    hire: async (data: object) => {
      const roles = { isCustomer: false, isSupplier: false, isCollaborator: true };
      const body = { name: 'Bia Fictícia', ...roles, ...data };
      const { body: created } = await person.http.post(`${base}/contacts`).send(body).expect(201);
      return (created as { id: string }).id;
    },
    get: async (id: string) =>
      (await person.http.get(`${base}/collaborators/${id}/hourly-rate`).expect(200)).body as object,
    save: async (id: string, data: object, status = 200) =>
      (
        await person.http
          .put(`${base}/collaborators/${id}/hourly-rate`)
          .send({ ...PLAN, ...data })
          .expect(status)
      ).body as { message: string },
  };
}

const COMMISSION = { bond: 'COMMISSION', commissionRate: '40' };

it('MEI: guarda o plano e calcula com o DAS do ano', async () => {
  const me = await owner('2027-01-15');
  const id = await me.hire(COMMISSION);
  expect(await me.get(id)).toEqual({ plan: null, result: null });
  const saved = await me.save(id, {});
  expect(saved).toMatchObject({
    plan: PLAN,
    result: {
      ...{ vacation: '400.00', thirteenth: '300.00', das: '93.15', socialSecurity: '0.00' },
      ...{ incomeTax: '0.00', total: '4293.15', hours: '165', daily: '195.14' },
      ...{ hourly: '26.02', payPerHour: '20.00', meiAnnualLimit: '110000.00' },
      ...{ isAboveMeiLimit: false, tablesYear: 2026 },
    },
  });
  expect(await me.get(id)).toEqual(saved);
  expect(await me.save(id, { desiredPay: '9000' })).toMatchObject({
    result: { isAboveMeiLimit: true },
  });
  // Mudar o cadastro não apaga o plano; deixar de ser colaborador, sim.
  await me.contact(id, { phone: '11987654321' });
  expect(await me.get(id)).toMatchObject({ plan: { desiredPay: '9000.00' } });
  await me.contact(id, { isCustomer: true, isCollaborator: false });
  await me.contact(id, { isCollaborator: true });
  expect(await me.get(id)).toEqual({ plan: null, result: null });
});

it('com CPF, o INSS depende de quem paga: 20% por conta própria ou 11% descontados', async () => {
  const me = await owner('2026-12-15');
  const id = await me.hire(COMMISSION);
  const individual = { workAs: 'INDIVIDUAL', workExpenses: '0' };
  expect(await me.save(id, individual)).toMatchObject({
    result: {
      ...{ withheld: false, contributionPercent: '20', socialSecurity: '1000.00', das: '0.00' },
      ...{ total: '5000.00', meiDas: '86.05', meiAnnualLimit: '81000.00' },
    },
  });
  await me.person.http
    .post(`${me.base}/profiles`)
    .send({
      ...{ validFrom: '2026-12-15', legalNature: '2062', size: 'ME', framework: 'ME' },
      taxRegime: 'SIMPLES_NACIONAL',
    })
    .expect(201);
  expect(await me.get(id)).toMatchObject({
    result: { withheld: true, contributionPercent: '11', total: '4494.38' },
  });
  // Quem aluga o espaço recebe dos próprios clientes.
  await me.contact(id, { bond: 'SPACE_RENTAL', rentedSpace: 'Cadeira' });
  expect(await me.get(id)).toMatchObject({ result: { withheld: false } });
});

it('só para terceiro ativo e com dados válidos', async () => {
  const me = await owner('2027-01-15');
  const id = await me.hire(COMMISSION);
  for (const wrong of [
    { workAs: 'OUTRO' },
    { desiredPay: '0' },
    { desiredPay: 3000 },
    { workExpenses: '-1' },
    { daysPerMonth: 0 },
    { daysPerMonth: 32 },
    { daysPerMonth: 1.5 },
    { hoursPerDay: '0' },
    { hoursPerDay: '24.01' },
    { hoursPerDay: '7,5' },
  ]) {
    await me.save(id, wrong, 400);
  }
  await me.contact(id, { bond: 'EMPLOYEE' });
  expect((await me.save(id, {}, 409)).message).toContain('terceiro');
  await me.contact(id, { ...COMMISSION, archived: true });
  await me.save(id, {}, 409);
  await me.save('00000000-0000-4000-8000-000000000000', {}, 404);
});
