import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

/** O que estes testes leem das respostas. */
interface Answer {
  id: string;
  title: string;
  message: string;
}

/** Empresa com uma fornecedora cadastrada, que não é cliente. */
async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async (path: string, body: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(body).expect(status)).body as Answer;
  const patch = async (path: string, body: object, status = 200) =>
    (await person.http.patch(`${base}/${path}`).send(body).expect(status)).body as Answer;
  const get = async (path: string, status = 200) =>
    (await person.http.get(`${base}/${path}`).expect(status)).body as Answer[];
  const ana = await post('contacts', { name: 'Ana', isCustomer: false, isSupplier: true });
  const data = (change: object = {}) => ({
    id: randomUUID() as string,
    contactId: ana.id,
    title: 'Visita técnica',
    date: '2026-03-10',
    start: '09:00',
    end: '10:30',
    ...change,
  });
  return { tenantId, post, patch, get, ana, data };
}

const MARCH = 'appointments?from=2026-03-01&to=2026-03-31';

it('marca, sem duplicar, e lista na ordem do relógio', async () => {
  const me = await owner();
  const data = me.data({ place: ' Rua Fictícia, 10 ', assignee: '', notes: 'Levar\r\nescada' });
  const [created, repeated] = await Promise.all([
    me.post('appointments', data),
    me.post('appointments', data),
  ]);
  expect(created).toEqual({
    id: data.id,
    contact: { id: me.ana.id, name: 'Ana' },
    collaborator: null,
    amount: null,
    commissionPaid: false,
    title: 'Visita técnica',
    date: '2026-03-10',
    start: '09:00',
    end: '10:30',
    assignee: null,
    place: 'Rua Fictícia, 10',
    notes: 'Levar\nescada',
    status: 'PENDING',
  });
  expect(repeated).toEqual(created);
  // Sem cliente, e em horários que se cruzam: não impede.
  await me.post('appointments', me.data({ contactId: null, start: '08:00', title: 'Banco' }));
  await me.post('appointments', me.data({ date: '2026-03-31', title: 'Fim do mês' }));
  await me.post('appointments', me.data({ date: '2026-04-01' }));
  const titles = (await me.get(MARCH)).map(({ title }) => title);
  expect(titles).toEqual(['Banco', 'Visita técnica', 'Fim do mês']);
  // Marcar um horário não muda as listas em que a pessoa está.
  expect(await me.get('contacts')).toEqual([
    expect.objectContaining({ isCustomer: false, isSupplier: true }),
  ]);
});

it('muda o horário e a situação, com auditoria só do que mudou', async () => {
  const me = await owner();
  const { id } = await me.post('appointments', me.data());
  const path = `appointments/${id}`;
  expect(await me.patch(path, { status: 'CONFIRMED' })).toMatchObject({ status: 'CONFIRMED' });
  await me.patch(path, { status: 'CONFIRMED' });
  expect(await me.patch(path, { date: '2026-03-11', start: '14:00', end: '15:00' })).toMatchObject({
    date: '2026-03-11',
    start: '14:00',
    status: 'CONFIRMED',
  });
  // Cancelado por engano, volta.
  await me.patch(path, { status: 'CANCELLED' });
  expect(await me.patch(path, { status: 'PENDING', contactId: null })).toMatchObject({
    status: 'PENDING',
    contact: null,
  });
  const actions = await test.database.withTenant(me.tenantId, async (tx) =>
    (
      await tx.auditEvent.findMany({ where: { subjectId: id }, orderBy: { occurredAt: 'asc' } })
    ).map(({ action }) => action),
  );
  expect(actions).toEqual([
    'APPOINTMENT_CREATED',
    ...Array.from({ length: 4 }, () => 'APPOINTMENT_CHANGED'),
  ]);
});

it('recusa dados inválidos, com o motivo', async () => {
  const me = await owner();
  const cases: [object, string][] = [
    [{ title: ' ' }, 'Diga o que vai ser feito'],
    [{ date: '2026-02-30' }, 'Informe o dia.'],
    [{ start: '9:00' }, 'a que horas começa'],
    [{ end: '24:00' }, 'a que horas termina'],
    [{ end: '09:00' }, 'precisa ser depois do início'],
    [{ status: 'OUTRA' }, 'Situação inválida.'],
    [{ notes: 'x'.repeat(1001) }, 'As observações'],
  ];
  for (const [change, message] of cases) {
    expect((await me.post('appointments', me.data(change), 400)).message).toContain(message);
  }
  const { id } = await me.post('appointments', me.data());
  // O término é conferido contra o início já gravado.
  await me.patch(`appointments/${id}`, { end: '08:00' }, 400);
  await me.get('appointments', 400);
  await me.get('appointments?from=2026-03-10&to=2026-03-09', 400);
  await me.get('appointments?from=2024-01-01&to=2026-03-09', 400);
  await me.post('appointments', me.data({ contactId: randomUUID() }), 404);
  await me.patch(`contacts/${me.ana.id}`, { archived: true });
  await me.post('appointments', me.data(), 409);
  // O que já estava marcado continua podendo mudar.
  await me.patch(`appointments/${id}`, { status: 'DONE' });
});
