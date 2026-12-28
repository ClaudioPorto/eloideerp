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
  number: number;
  message: string;
}

/** Empresa com uma cliente cadastrada, que não é fornecedora. */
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
  const ana = await post('contacts', { name: 'Ana', isCustomer: true, isSupplier: false });
  const data = (change: object = {}) => ({
    id: randomUUID() as string,
    party: 'CUSTOMER',
    contactId: ana.id,
    kind: 'MAINTENANCE',
    description: 'Manutenção do ar-condicionado',
    startDate: '2026-01-10',
    endDate: '2027-01-09',
    warrantyUntil: '2027-04-09',
    amount: '250',
    billing: 'MONTHLY',
    ...change,
  });
  return { tenantId, post, patch, get, ana, data };
}

it('cria com número em sequência, sem duplicar nem mexer no Financeiro', async () => {
  const me = await owner();
  const data = me.data();
  const created = await me.post('agreements', data);
  expect(created).toEqual({
    ...data,
    contactId: undefined,
    number: 1,
    contact: { id: me.ana.id, name: 'Ana' },
    amount: '250.00',
    notes: null,
    ended: false,
  });
  expect(await me.post('agreements', data)).toEqual(created);
  const open = { endDate: null, warrantyUntil: null, amount: null, billing: null };
  const many = await Promise.all(
    Array.from({ length: 4 }, () => me.post('agreements', me.data(open))),
  );
  expect(many.map(({ number }) => number).sort()).toEqual([2, 3, 4, 5]);
  const numbers = (await me.get('agreements')).map(({ number }) => number);
  expect(numbers).toEqual([5, 4, 3, 2, 1]);
  expect(await me.get('financial-titles')).toMatchObject({ titles: [] });
});

it('renova, encerra e reabre, com auditoria', async () => {
  const me = await owner();
  const { id } = await me.post('agreements', me.data());
  const path = `agreements/${id}`;
  const renewal = { endDate: '2028-01-09', amount: '280' };
  expect(await me.patch(path, renewal)).toMatchObject({ endDate: '2028-01-09', amount: '280.00' });
  await me.patch(path, renewal);
  expect(await me.patch(path, { ended: true })).toMatchObject({ ended: true });
  await me.patch(path, { ended: true });
  expect(await me.patch(path, { ended: false })).toMatchObject({ ended: false });
  const actions = await test.database.withTenant(me.tenantId, async (tx) =>
    (
      await tx.auditEvent.findMany({ where: { subjectId: id }, orderBy: { occurredAt: 'asc' } })
    ).map(({ action }) => action),
  );
  expect(actions).toEqual([
    'AGREEMENT_CREATED',
    'AGREEMENT_CHANGED',
    'AGREEMENT_ENDED',
    'AGREEMENT_REOPENED',
  ]);
});

it('com um fornecedor, o cadastro entra também na lista de fornecedores', async () => {
  const me = await owner();
  await me.post('agreements', me.data({ party: 'SUPPLIER', kind: 'RENTAL' }));
  expect(await me.get('contacts')).toEqual([
    expect.objectContaining({ isCustomer: true, isSupplier: true }),
  ]);
});

it('recusa dados inválidos, com o motivo', async () => {
  const me = await owner();
  const cases: [object, string][] = [
    [{ party: 'OUTRO' }, 'com um cliente ou com um fornecedor'],
    [{ contactId: '' }, 'Escolha com quem é o contrato.'],
    [{ kind: 'OUTRO' }, 'Escolha o tipo.'],
    [{ description: '' }, 'Diga o que foi combinado'],
    [{ startDate: '' }, 'Informe o dia em que começa.'],
    [{ endDate: '2026-01-09' }, 'O término não pode ser antes'],
    [{ warrantyUntil: '2026-01-09' }, 'A garantia não pode acabar antes'],
    [{ amount: '-1' }, 'Informe o valor em reais'],
    [{ billing: null }, 'total ou por mês'],
    [{ kind: 'WARRANTY' }, 'não tem outro término'],
    [{ kind: 'WARRANTY', endDate: null, warrantyUntil: null }, 'até quando vai a garantia'],
  ];
  for (const [change, message] of cases) {
    expect((await me.post('agreements', me.data(change), 400)).message).toContain(message);
  }
  const { id } = await me.post('agreements', me.data());
  // O término é conferido contra o início já gravado.
  await me.patch(`agreements/${id}`, { endDate: '2025-12-31' }, 400);
  await me.post('agreements', me.data({ contactId: randomUUID() }), 404);
  await me.patch(`contacts/${me.ana.id}`, { archived: true });
  await me.post('agreements', me.data(), 409);
  // O que já existe continua podendo mudar.
  await me.patch(`agreements/${id}`, { notes: 'Conferir em março' });
});
