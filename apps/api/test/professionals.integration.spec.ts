import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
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
}

async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async (path: string, body: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(body).expect(status)).body as Answer;
  const patch = async (path: string, body: object, status = 200) =>
    (await person.http.patch(`${base}/${path}`).send(body).expect(status)).body as Answer;
  const get = async (path: string) =>
    (await person.http.get(`${base}/${path}`).expect(200)).body as Answer[];
  const hire = (name: string, specialty?: string) =>
    post('professionals', { id: randomUUID(), name, specialty });
  const slot = (change: object = {}) => ({
    ...{ id: randomUUID(), title: 'Corte' },
    ...{ date: '2026-03-10', start: '09:00', end: '10:00', ...change },
  });
  return { tenantId, post, patch, get, hire, slot };
}

const actionsOf = (tenantId: string, subjectId: string) =>
  test.database.withTenant(tenantId, async (tx) =>
    (await tx.auditEvent.findMany({ where: { subjectId }, orderBy: { occurredAt: 'asc' } })).map(
      ({ action }) => action,
    ),
  );

it('cadastra sem duplicar, edita, arquiva e reativa, com auditoria', async () => {
  const me = await owner();
  const data = { id: randomUUID(), name: ' Bia Fictícia ', specialty: 'Cabeleireira' };
  const [bia, repeated] = await Promise.all([
    me.post('professionals', data),
    me.post('professionals', data),
  ]);
  expect(bia).toEqual({
    id: data.id,
    name: 'Bia Fictícia',
    specialty: 'Cabeleireira',
    archived: false,
  });
  expect(repeated).toEqual(bia);
  const path = `professionals/${bia.id}`;
  expect(await me.patch(path, { specialty: '' })).toMatchObject({ specialty: null });
  await me.patch(path, { specialty: null });

  // O nome não se repete entre os ativos; arquivar o libera.
  const again = { id: randomUUID(), name: 'BIA FICTÍCIA' };
  expect((await me.post('professionals', again, 409)).message).toContain('Já existe');
  await me.patch(path, { archived: true });
  await me.post('professionals', again);
  await me.patch(path, { archived: false }, 409);
  expect(await me.patch(path, { name: 'Bia Souza', archived: false })).toMatchObject({
    name: 'Bia Souza',
    archived: false,
  });
  expect(await me.get('professionals')).toHaveLength(2);
  expect((await actionsOf(me.tenantId, bia.id)).sort()).toEqual([
    'PROFESSIONAL_ARCHIVED',
    'PROFESSIONAL_CHANGED',
    'PROFESSIONAL_CHANGED',
    'PROFESSIONAL_CREATED',
    'PROFESSIONAL_RESTORED',
  ]);
  await me.post('professionals', { id: randomUUID(), name: ' ' }, 400);
});

it('marca o horário com o profissional, no lugar do nome escrito', async () => {
  const me = await owner();
  const [bia, caio] = [await me.hire('Bia'), await me.hire('Caio', 'Barbeiro')];
  const written = await me.post('appointments', me.slot({ assignee: 'Bia' }));
  expect(written).toMatchObject({ assignee: 'Bia', professional: null });
  const path = `appointments/${written.id}`;
  expect(await me.patch(path, { professionalId: bia.id })).toMatchObject({
    assignee: null,
    professional: { id: bia.id, name: 'Bia' },
  });
  await me.patch(path, { professionalId: caio.id });

  // Arquivar não mexe no que já está marcado, mas não aceita horários novos.
  await me.patch(`professionals/${caio.id}`, { archived: true });
  expect(await me.patch(path, { status: 'DONE' })).toMatchObject({
    professional: { id: caio.id, name: 'Caio' },
  });
  const refused = await me.post('appointments', me.slot({ professionalId: caio.id }), 409);
  expect(refused.message).toContain('arquivado');
  await me.post('appointments', me.slot({ professionalId: randomUUID() }), 404);
  expect(await me.patch(path, { professionalId: null })).toMatchObject({ professional: null });
});

it('não aceita o profissional de outro cliente', async () => {
  const [me, other] = [await owner(), await owner()];
  const { id } = await other.hire('Bia');
  await me.post('appointments', me.slot({ professionalId: id }), 404);
  await me.patch(`professionals/${id}`, { name: 'Outra' }, 404);
  expect(await me.get('professionals')).toEqual([]);
});
