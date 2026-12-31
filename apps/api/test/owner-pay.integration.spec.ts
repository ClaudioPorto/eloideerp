import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { setContract } from '../scripts/lib/contract.ts';
import { asOperator } from './billing.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());
afterEach(() => vi.useRealTimers());

/** Só a data muda: os prazos do servidor continuam no relógio de verdade. */
const setToday = (date: string) =>
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${date}T15:00:00Z`) });

const OWNER = {
  ...{ name: 'Motorista Fictício', document: '529.982.247-25' },
  ...{ phone: '(11) 98765-4321', specialty: 'Motorista' },
};
const PAY = { monthlyIncome: '3000', daysPerMonth: 22, payDay: 5, owner: OWNER };

interface Pay {
  owner: { id: string } | null;
  salaryTitle: { id: string; nextDate: string } | null;
  nextReserve: { date: string; amount: string } | null;
  reserved: string;
  reserves: { kind: string; amount: string }[];
  movements: { id: string; amount: string; undone: boolean }[];
}
interface Title {
  id: string;
  description: string;
  amount: string;
  dueDate: string;
  category: { name: string };
}

async function mei() {
  const person = await new Person(test).join();
  const { companyId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const get = async <T>(path: string) =>
    (await person.http.get(`${base}/${path}`).expect(200)).body as T;
  const post = async (path: string, body: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(body).expect(status)).body as { id: string };
  const { id: accountId } = await post('financial-accounts', {
    ...{ name: 'Banco', kind: 'CHECKING', openingBalance: '5000', openingDate: '2026-12-01' },
  });
  return {
    ...{ person, companyId, base, get, post, accountId },
    read: () => get<Pay>('owner-pay'),
    set: async (change: object = {}, status = 200) =>
      (
        await person.http
          .put(`${base}/owner-pay`)
          .send({ ...PAY, ...change })
          .expect(status)
      ).body as Pay & { message: string },
    use: async (data: object, status = 200) =>
      (
        await person.http
          .post(`${base}/owner-pay/reserve-uses`)
          .send({ id: randomUUID(), accountId, ...data })
          .expect(status)
      ).body as Pay & { message: string },
    salaries: async () =>
      (await get<{ titles: Title[] }>('financial-titles')).titles.map(
        ({ description, amount, dueDate }) => [description, amount, dueDate],
      ),
  };
}

it('cadastra o dono como colaborador e agenda o salário, sem reservar antes do dia', async () => {
  setToday('2026-12-31');
  const me = await mei();
  expect(await me.read()).toMatchObject({ isMei: true, owner: null, reserved: '0.00' });
  const pay = await me.set();
  expect(pay).toMatchObject({
    owner: { name: 'Motorista Fictício', document: '52998224725', specialty: 'Motorista' },
    ...{ salary: '3000.00', payDay: 5, reserved: '0.00', movements: [] },
    nextReserve: { date: '2027-01-05' },
  });
  expect(await me.get('contacts?role=collaborator')).toMatchObject([
    { id: pay.owner!.id, bond: 'OWNER', isCustomer: false, isSupplier: false },
  ]);
  expect(await me.salaries()).toEqual([['Salário de Motorista Fictício', '3000.00', '2027-01-05']]);
  // O salário não entra duas vezes na meta: nas contas fixas e como salário.
  expect(await me.get('driver-goal')).toMatchObject({
    ...{ monthlyIncome: '3000.00', recurringBills: '0.00' },
  });
  // Repetir não muda nada.
  expect(await me.set()).toEqual(pay);
  expect(await me.salaries()).toHaveLength(1);
});

it('no dia do pagamento reserva cada encargo, e pagar com a reserva cria a despesa', async () => {
  setToday('2026-12-31');
  const me = await mei();
  const { nextReserve } = await me.set();
  setToday('2027-01-05');
  const pay = await me.read();
  expect(pay.reserved).toBe(nextReserve!.amount);
  expect(pay.nextReserve!.date).toBe('2027-02-05');
  const das = pay.reserves.find(({ kind }) => kind === 'DAS')!.amount;
  expect(pay.reserves).toEqual([
    { kind: 'THIRTEENTH', amount: '272.73' },
    { kind: 'VACATION', amount: '363.64' },
    { kind: 'DAS', amount: das },
  ]);
  // Ler de novo, mesmo duas vezes juntas, não guarda outra vez.
  await Promise.all([me.read(), me.read()]);
  expect((await me.read()).movements).toHaveLength(3);
  // O dinheiro continua na conta.
  expect(await me.get('financial-cash-flow?month=2027-01')).toMatchObject({
    total: { closing: '5000.00' },
  });

  const use = { id: randomUUID(), kind: 'DAS', amount: das, date: '2027-01-05' };
  expect((await me.use({ ...use, amount: '9999' }, 409)).message).toContain('Informe até');
  await me.use({ ...use, amount: '0' }, 400);
  await me.use({ ...use, date: '2027-01-06' }, 400);
  const paid = await me.use(use);
  expect(paid.reserved).toBe('636.37');
  expect(await me.use(use)).toEqual(paid);
  await me.use({ ...use, amount: '1' }, 409);
  const { entries } = await me.get<{ entries: object[] }>('financial-entries?month=2027-01');
  expect(entries).toMatchObject([
    { id: use.id, amount: das, contact: null, category: { name: 'DAS do MEI' } },
  ]);
  // Estornar a despesa devolve o valor à reserva.
  await me.post(`financial-entries/${use.id}/reversal`, { reason: 'Valor errado' }, 200);
  const undone = await me.read();
  expect(undone.reserved).toBe(pay.reserved);
  expect(undone.movements.find(({ id }) => id === use.id)).toMatchObject({ undone: true });

  // Liberar sem pagar não cria despesa.
  const freed = await me.use({
    kind: 'VACATION',
    amount: '363.64',
    date: '2027-01-05',
    accountId: null,
  });
  expect(Number(freed.reserved)).toBeCloseTo(Number(pay.reserved) - 363.64, 2);
  expect(
    (await me.get<{ entries: object[] }>('financial-entries?month=2027-01')).entries,
  ).toHaveLength(1);
});

it('meses sem abrir o sistema são guardados de uma vez, até completar o 13º e as férias', async () => {
  setToday('2027-01-01');
  const me = await mei();
  await me.set();
  // Um ano depois, o teste grátis já teria acabado.
  await asOperator((client) =>
    setContract(client, { email: me.person.email, resources: ['financeiro', 'fiscal'] }),
  );
  setToday('2028-02-10');
  await me.person.signIn().expect(200);
  const { reserves, nextReserve } = await me.read();
  expect(nextReserve!.date).toBe('2028-03-05');
  expect(reserves.slice(0, 2)).toEqual([
    { kind: 'THIRTEENTH', amount: '3000.00' },
    { kind: 'VACATION', amount: '4000.00' },
  ]);
});

it('mudar o salário ou o dia vale para o próximo pagamento e não cobra um mês duas vezes', async () => {
  setToday('2027-01-02');
  const me = await mei();
  const { salaryTitle, owner } = await me.set();
  // Pelo app, só com o salário e os dias.
  await me.person.http
    .put(`${me.base}/driver-goal`)
    .send({ monthlyIncome: '3500', daysPerMonth: 20 })
    .expect(200);
  const name = 'Salário de Motorista Fictício';
  expect(await me.salaries()).toEqual([[name, '3500.00', '2027-01-05']]);

  // Janeiro já foi pago, antes do dia: a mudança começa em fevereiro.
  const { titles } = await me.get<{ titles: Title[] }>('financial-titles');
  expect(titles[0]!.category.name).toBe('Salário do dono');
  await me.post(`financial-titles/${titles[0]!.id}/settlements`, {
    ...{ id: randomUUID(), accountId: me.accountId, amount: '3500', paymentDate: '2027-01-02' },
  });
  setToday('2027-01-03');
  const changed = await me.set({ monthlyIncome: '4000', payDay: 10 });
  expect(changed.salaryTitle!.id).not.toBe(salaryTitle!.id);
  expect(changed).toMatchObject({
    ...{ salaryTitle: { nextDate: '2027-02-10' }, nextReserve: { date: '2027-01-10' } },
    owner: { id: owner!.id },
  });
  expect(await me.salaries()).toEqual([]);
  setToday('2027-01-15');
  await me.person.signIn().expect(200);
  expect(await me.salaries()).toEqual([[name, '4000.00', '2027-02-10']]);
  expect((await me.read()).reserves[0]).toEqual({ kind: 'THIRTEENTH', amount: '363.64' });

  // O salário só muda no cadastro do dono.
  const { id } = (await me.read()).salaryTitle!;
  await me.post(`recurring-titles/${id}/end`, {}, 409);
  // Salário zero para de agendar.
  expect(await me.set({ monthlyIncome: '0' })).toMatchObject({ salaryTitle: null });
  expect(await me.salaries()).toEqual([]);
});

it('o DAS que já é conta do mês não é reservado', async () => {
  setToday('2027-01-05');
  const me = await mei();
  const { id: categoryId } = await me.post('financial-categories', {
    ...{ name: 'Impostos', kind: 'EXPENSE' },
  });
  await me.post('recurring-titles', {
    ...{ id: randomUUID(), categoryId, amount: '90', description: 'DAS do MEI' },
    startDate: '2027-01-20',
  });
  await me.set();
  expect(await me.read()).toMatchObject({ reserved: '636.37', charges: { isDasInBills: true } });
});

it('aproveita o cadastro que já existe e protege o do dono', async () => {
  const me = await mei();
  const { id } = await me.post('contacts', {
    ...{ name: 'Cláudio', document: OWNER.document, isSupplier: false },
  });
  await me.post('contacts', { name: 'Outra Pessoa', document: '111.444.777-35' });
  expect((await me.set({ owner: { ...OWNER, name: 'Outra Pessoa' } }, 409)).message).toContain(
    'Já existe um cadastro ativo',
  );
  await me.set({ owner: { ...OWNER, document: '12ABC34501DE35' } }, 400);
  await me.set({ payDay: 29 }, 400);
  expect((await me.set()).owner!.id).toBe(id);
  const [owner] = await me.get<object[]>('contacts?role=collaborator');
  expect(owner).toMatchObject({ name: OWNER.name, bond: 'OWNER', isCustomer: true });

  const change = (data: object, status: number) =>
    me.person.http.patch(`${me.base}/contacts/${id}`).send(data).expect(status);
  await change({ archived: true }, 409);
  await change({ bond: 'EMPLOYEE' }, 409);
  await change({ email: 'dono@example.com' }, 200);
  await me.post('contacts', { name: 'Falso dono', isCollaborator: true, bond: 'OWNER' }, 400);
});

it('fora do MEI não cadastra o dono', async () => {
  const me = await mei();
  await me.person.http
    .post(`${me.base}/profiles`)
    .send({
      ...{ validFrom: '2025-01-01', legalNature: '213-5', framework: 'ME', size: 'ME' },
      taxRegime: 'SIMPLES_NACIONAL',
    })
    .expect(201);
  expect(await me.read()).toMatchObject({ isMei: false });
  await me.set({}, 409);
});
