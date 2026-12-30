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

const COLLABORATOR = { isCustomer: false, isSupplier: false, isCollaborator: true };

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
  const names = async (role?: string) =>
    (await get(`contacts${role ? `?role=${role}` : ''}`)).map(
      (item) => (item as unknown as { name: string }).name,
    );
  const hire = (name: string, specialty?: string) =>
    post('contacts', { name, specialty, ...COLLABORATOR });
  const slot = (change: object = {}) => ({
    ...{ id: randomUUID(), title: 'Corte' },
    ...{ date: '2026-03-10', start: '09:00', end: '10:00', ...change },
  });
  return { tenantId, post, patch, get, names, hire, slot };
}

/** Quantas linhas cada tabela tem no tenant. */
const rows = (tenantId: string) =>
  test.database.withTenant(tenantId, async (tx) => ({
    person: await tx.person.count(),
    customer: await tx.customer.count(),
    supplier: await tx.supplier.count(),
    collaborator: await tx.collaborator.count(),
  }));

it('cada papel tem a sua lista, e a pessoa é cadastrada uma vez só', async () => {
  const me = await owner();
  const bia = await me.hire(' Bia Fictícia ', 'Cabeleireira');
  expect(bia).toMatchObject({ name: 'Bia Fictícia', specialty: 'Cabeleireira', ...COLLABORATOR });
  await me.post('contacts', { name: 'Ana', isSupplier: false });
  expect(await me.names('collaborator')).toEqual(['Bia Fictícia']);
  // Sem dizer a lista, como faz o app, só clientes e fornecedores.
  expect(await me.names()).toEqual(['Ana']);
  await me.get('contacts?role=x', 400);

  // O nome não se repete entre os papéis: a mesma pessoa ganha outro papel no mesmo cadastro.
  const refused = await me.post('contacts', { name: 'BIA FICTÍCIA' }, 409);
  expect(refused.message).toContain('edite o cadastro dela');
  const path = `contacts/${bia.id}`;
  const terms = { isCustomer: true, isSupplier: true, minOrder: '50', freight: '7.5' };
  expect(await me.patch(path, terms)).toMatchObject({
    ...{ isCustomer: true, isSupplier: true, isCollaborator: true },
    ...{ minOrder: '50.00', freight: '7.50', specialty: 'Cabeleireira' },
  });
  expect(await me.names('customer')).toEqual(['Ana', 'Bia Fictícia']);
  expect(await rows(me.tenantId)).toEqual({ person: 2, customer: 2, supplier: 1, collaborator: 1 });
  // Uma mudança de um papel não mexe nos outros.
  expect(await me.patch(path, { specialty: '' })).toMatchObject({
    ...{ minOrder: '50.00', specialty: null, isCollaborator: true },
  });
});

it('deixar um papel apaga só o que era dele, e pelo menos um precisa ficar', async () => {
  const me = await owner();
  const { id } = await me.post('contacts', {
    ...{ name: 'Bia', phone: '11987654321', minOrder: '50', specialty: 'Manicure' },
    isCollaborator: true,
  });
  const path = `contacts/${id}`;
  const left = await me.patch(path, { isSupplier: false, isCollaborator: false });
  expect(left).toMatchObject({
    ...{ phone: '11987654321', minOrder: null, specialty: null },
    ...{ isCustomer: true, isSupplier: false, isCollaborator: false },
  });
  await me.patch(path, { isCustomer: false }, 400);
  expect(await rows(me.tenantId)).toEqual({ person: 1, customer: 1, supplier: 0, collaborator: 0 });
  // Dado de um papel que a pessoa não tem não é guardado nem vira mudança.
  expect(await me.patch(path, { specialty: 'Manicure', freight: '9' })).toEqual(left);
});

it('marca o horário com o colaborador, no lugar do nome escrito', async () => {
  const me = await owner();
  const [bia, caio] = [await me.hire('Bia'), await me.hire('Caio', 'Barbeiro')];
  const written = await me.post('appointments', me.slot({ assignee: 'Bia' }));
  expect(written).toMatchObject({ assignee: 'Bia', collaborator: null });
  const path = `appointments/${written.id}`;
  expect(await me.patch(path, { collaboratorId: bia.id })).toMatchObject({
    assignee: null,
    collaborator: { id: bia.id, name: 'Bia' },
  });
  await me.patch(path, { collaboratorId: caio.id });

  // Arquivar não mexe no que já está marcado, mas não aceita horários novos.
  await me.patch(`contacts/${caio.id}`, { archived: true });
  expect(await me.patch(path, { status: 'DONE' })).toMatchObject({
    collaborator: { id: caio.id, name: 'Caio' },
  });
  const refused = await me.post('appointments', me.slot({ collaboratorId: caio.id }), 409);
  expect(refused.message).toContain('arquivado');
  await me.post('appointments', me.slot({ collaboratorId: randomUUID() }), 404);
  expect(await me.patch(path, { collaboratorId: null })).toMatchObject({ collaborator: null });
  // Um cliente não atende.
  const client = await me.post('contacts', { name: 'Ana', isSupplier: false });
  await me.post('appointments', me.slot({ collaboratorId: client.id }), 404);
});

it('não aceita o colaborador de outro cliente do sistema', async () => {
  const [me, other] = [await owner(), await owner()];
  const { id } = await other.hire('Bia');
  await me.post('appointments', me.slot({ collaboratorId: id }), 404);
  await me.patch(`contacts/${id}`, { name: 'Outra' }, 404);
  expect(await me.names('collaborator')).toEqual([]);
});
