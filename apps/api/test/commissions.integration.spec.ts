import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { todayInBrazil } from '../src/shared/time/civil-date.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Answer {
  id: string;
  message: string;
  amount: string;
  cancelled: boolean;
}
interface Commissions {
  pending: { id: string; amount: string; rate: string; commission: string }[];
  total: string;
  withoutAmount: number;
  payments: Answer[];
}

const today = todayInBrazil();
const ONLY_COLLABORATOR = { isCustomer: false, isSupplier: false, isCollaborator: true };

async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async (path: string, body: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(body).expect(status)).body as Answer;
  const patch = async (path: string, body: object, status = 200) =>
    (await person.http.patch(`${base}/${path}`).send(body).expect(status)).body as Answer;
  const get = async <T>(path: string, status = 200) =>
    (await person.http.get(`${base}/${path}`).expect(status)).body as T;
  const hire = (data: object = {}, status = 201) =>
    post('contacts', { name: `Bia ${randomUUID()}`, ...ONLY_COLLABORATOR, ...data }, status);
  const serve = (collaboratorId: string, data: object = {}, status = 201) =>
    post(
      'appointments',
      {
        ...{ id: randomUUID(), title: 'Corte', collaboratorId, status: 'DONE', amount: '80' },
        ...{ date: '2026-03-10', start: '09:00', end: '10:00', ...data },
      },
      status,
    );
  const commissions = (id: string) => get<Commissions>(`collaborators/${id}/commissions`);
  const account = await post('financial-accounts', {
    ...{ name: 'Caixa', kind: 'CASH', openingBalance: '1000', openingDate: '2026-01-01' },
  });
  const expense = await post('financial-categories', { name: 'Comissões', kind: 'EXPENSE' });
  const income = await post('financial-categories', { name: 'Aluguéis', kind: 'INCOME' });
  const payment = (appointmentIds: string[], amount: string, change: object = {}) => ({
    id: randomUUID(),
    appointmentIds,
    expense: {
      ...{ id: randomUUID(), categoryId: expense.id, amount, purchaseDate: '2026-03-31' },
      ...{ payment: { when: 'NOW', accountId: account.id }, ...change },
    },
  });
  const pay = (id: string, body: object, status = 201) =>
    post(`collaborators/${id}/commission-payments`, body, status);
  return {
    ...{ tenantId, post, patch, get, hire, serve, commissions, payment, pay },
    ...{ accountId: account.id, expenseId: expense.id, incomeId: income.id },
  };
}

it('guarda o vínculo e só o que vale para ele', async () => {
  const me = await owner();
  const bia = await me.hire({ bond: 'COMMISSION', commissionRate: '40', rentedSpace: 'Cadeira' });
  expect(bia).toMatchObject({ bond: 'COMMISSION', commissionRate: '40', rentedSpace: null });
  const path = `contacts/${bia.id}`;
  expect(await me.patch(path, { bond: 'EMPLOYEE' })).toMatchObject({ commissionRate: '40' });
  expect(await me.patch(path, { commissionRate: null })).toMatchObject({ commissionRate: null });
  const missing = await me.patch(path, { bond: 'COMMISSION' }, 400);
  expect(missing.message).toContain('percentual');
  const rented = { bond: 'SPACE_RENTAL', rentedSpace: 'Cadeira de corte', commissionRate: '10' };
  expect(await me.patch(path, rented)).toMatchObject({
    ...{ bond: 'SPACE_RENTAL', rentedSpace: 'Cadeira de corte', commissionRate: null },
  });
  // Mudar outro campo não mexe no vínculo.
  expect(await me.patch(path, { phone: '11987654321' })).toMatchObject({
    rentedSpace: 'Cadeira de corte',
  });
  expect(await me.patch(path, { isCustomer: true, isCollaborator: false })).toMatchObject({
    ...{ bond: null, rentedSpace: null },
  });
  for (const commissionRate of ['0', '100.01', '12,5', '1.234', 40]) {
    await me.hire({ bond: 'COMMISSION', commissionRate }, 400);
  }
  await me.hire({ bond: 'COMMISSION' }, 400);
  await me.hire({ bond: 'OUTRO' }, 400);
  await me.hire({ bond: 'COMMISSION', commissionRate: '100' });
});

it('salário e aluguel do espaço não fazem do colaborador fornecedor nem cliente', async () => {
  const me = await owner();
  const { id } = await me.hire({ bond: 'EMPLOYEE' });
  const monthly = (categoryId: string) => ({
    ...{ id: randomUUID(), categoryId, amount: '1800', description: 'Todo mês' },
    ...{ startDate: today, contactId: id },
  });
  await me.post('recurring-titles', monthly(me.expenseId));
  await me.post('recurring-titles', monthly(me.incomeId));
  await me.post('financial-entries', {
    ...{ id: randomUUID(), categoryId: me.expenseId, accountId: me.accountId, amount: '50' },
    ...{ description: 'Vale', competenceDate: today, paymentDate: today, contactId: id },
  });
  expect(await me.get('contacts')).toEqual([]);
  expect(await me.get('contacts?role=collaborator')).toMatchObject([ONLY_COLLABORATOR]);
  // Quem não é colaborador continua entrando na lista que faltava.
  const ana = await me.post('contacts', { name: 'Ana', isSupplier: false });
  await me.post('recurring-titles', { ...monthly(me.expenseId), contactId: ana.id });
  expect(await me.get('contacts?role=supplier')).toMatchObject([{ name: 'Ana' }]);
});

it('soma a comissão dos serviços concluídos, com o percentual daquele dia', async () => {
  const me = await owner();
  const { id } = await me.hire({ bond: 'COMMISSION', commissionRate: '40' });
  const first = await me.serve(id);
  expect(first).toMatchObject({ amount: '80.00', commissionPaid: false });
  await me.serve(id, { status: 'CONFIRMED' });
  const free = await me.serve(id, { amount: null, start: '11:00', end: '12:00' });
  await me.patch(`contacts/${id}`, { commissionRate: '12.5' });
  await me.serve(id, { date: '2026-03-11', amount: '99.90' });
  expect(await me.commissions(id)).toMatchObject({
    pending: [
      { id: first.id, amount: '80.00', rate: '40', commission: '32.00' },
      { amount: '99.90', rate: '12.5', commission: '12.49' },
    ],
    ...{ total: '44.49', withoutAmount: 1, payments: [] },
  });
  // Corrigir o valor mantém o percentual do dia, também em quem não tinha valor.
  await me.patch(`appointments/${first.id}`, { amount: '100' });
  await me.patch(`appointments/${free.id}`, { amount: '10' });
  expect(await me.commissions(id)).toMatchObject({ total: '56.49', withoutAmount: 0 });
  // Um toque errado se desfaz, e outro colaborador tem o percentual dele.
  const other = await me.hire({ bond: 'EMPLOYEE' });
  await me.patch(`appointments/${first.id}`, { status: 'MISSED' });
  await me.patch(`appointments/${free.id}`, { collaboratorId: other.id });
  expect(await me.commissions(id)).toMatchObject({ total: '12.49' });
  expect(await me.commissions(other.id)).toMatchObject({ pending: [], total: '0.00' });

  // Concluído antes de haver percentual: conta quando o valor é informado.
  await me.patch(`contacts/${other.id}`, { commissionRate: '10' });
  expect(await me.commissions(other.id)).toMatchObject({ total: '0.00' });
  await me.patch(`appointments/${free.id}`, { amount: '20' });
  expect(await me.commissions(other.id)).toMatchObject({ total: '2.00' });
});

it('paga uma vez só, vira despesa e pode ser desfeito', async () => {
  const me = await owner();
  const { id } = await me.hire({ bond: 'COMMISSION', commissionRate: '50' });
  const [one, two] = [await me.serve(id), await me.serve(id)];
  const body = me.payment([one.id, two.id], '80');
  // Dois toques ao mesmo tempo gravam um pagamento só.
  const [paid, repeated] = await Promise.all([me.pay(id, body), me.pay(id, body)]);
  expect(repeated).toEqual(paid);
  expect(paid).toMatchObject({ amount: '80.00', services: 2, cancelled: false });
  await me.pay(id, { ...body, expense: { ...body.expense, amount: '70' } }, 409);
  await me.pay(id, me.payment([one.id], '40'), 409);
  const entries = await me.get<{ entries: object[] }>('financial-entries?month=2026-03');
  expect(entries.entries).toMatchObject([
    { id: body.expense.id, amount: '80.00', kind: 'EXPENSE', contact: { id } },
  ]);
  expect(await me.commissions(id)).toMatchObject({ pending: [], payments: [{ id: body.id }] });

  const service = `appointments/${one.id}`;
  for (const change of [{ amount: '90' }, { status: 'CANCELLED' }, { collaboratorId: null }]) {
    expect((await me.patch(service, change, 409)).message).toContain('já foi paga');
  }
  expect(await me.patch(service, { notes: 'Gostou' })).toMatchObject({ commissionPaid: true });

  const undo = `collaborators/${id}/commission-payments/${body.id}/cancellation`;
  expect(await me.post(undo, {}, 200)).toMatchObject({ cancelled: true, services: 2 });
  await me.post(undo, {}, 200);
  expect(await me.commissions(id)).toMatchObject({
    total: '80.00',
    payments: [{ cancelled: true }],
  });
  expect(await me.patch(service, { amount: '90' })).toMatchObject({ commissionPaid: false });

  // A pagar depois: vira um título, e com parcela paga não se desfaz.
  const later = me.payment([one.id, two.id], '85', {
    payment: { when: 'LATER', dueDate: '2026-04-05', installments: 1 },
  });
  await me.pay(id, later);
  await me.post(`financial-titles/${later.expense.id}/settlements`, {
    ...{ id: randomUUID(), accountId: me.accountId, amount: '85', paymentDate: '2026-04-05' },
  });
  await me.post(`collaborators/${id}/commission-payments/${later.id}/cancellation`, {}, 409);
});

it('dois pagamentos diferentes ao mesmo tempo não pagam o mesmo serviço', async () => {
  const me = await owner();
  const { id } = await me.hire({ bond: 'COMMISSION', commissionRate: '50' });
  const { id: service } = await me.serve(id);
  const results = await Promise.allSettled(
    [1, 2].map(() => me.pay(id, me.payment([service], '40'))),
  );
  expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
  expect((await me.commissions(id)).payments).toHaveLength(1);
});

it('recusa valor diferente, serviço de outro, categoria de receita e dados inválidos', async () => {
  const me = await owner();
  const { id } = await me.hire({ bond: 'COMMISSION', commissionRate: '50' });
  const other = await me.hire({ bond: 'COMMISSION', commissionRate: '50' });
  const mine = await me.serve(id);
  const theirs = await me.serve(other.id);
  expect((await me.pay(id, me.payment([mine.id], '39'), 409)).message).toContain('Atualize');
  await me.pay(id, me.payment([mine.id, theirs.id], '80'), 409);
  await me.pay(id, me.payment([mine.id], '40', { categoryId: me.incomeId }), 400);
  await me.pay(id, me.payment([], '40'), 400);
  await me.pay(id, me.payment([mine.id, mine.id], '80'), 400);
  await me.pay(randomUUID(), me.payment([mine.id], '40'), 404);
  const client = await me.post('contacts', { name: 'Ana', isSupplier: false });
  await me.get(`collaborators/${client.id}/commissions`, 404);
  const stranger = await owner();
  await stranger.get(`collaborators/${id}/commissions`, 404);
  await me.serve(id, { amount: '0' }, 400);
  expect(await me.commissions(id)).toMatchObject({ total: '40.00', payments: [] });
});
