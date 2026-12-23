import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

const CLIENT_REQUEST_ID = randomUUID();

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

async function owner() {
  const person = await new Person(test).join();
  const registered = await person.http
    .post('/v1/companies')
    .set('X-Request-Id', CLIENT_REQUEST_ID)
    .send({ cnpj: '12ABC34501DE35', legalName: 'Empresa Fictícia', meiSince: '2024-03-15' })
    .expect(201);
  const { body } = await person.http.get('/v1/scope').expect(200);
  return {
    person,
    userId: await person.userId(),
    companyId: registered.body[0].id as string,
    requestId: registered.headers['x-request-id'],
    tenantId: body.tenantId as string,
  };
}

const events = (tenantId: string) =>
  test.database.withTenant(tenantId, (tx) =>
    tx.auditEvent.findMany({ orderBy: { occurredAt: 'asc' } }),
  );

const changeProfile = (
  { person, companyId }: Awaited<ReturnType<typeof owner>>,
  validFrom: string,
) =>
  person.http.post(`/v1/companies/${companyId}/profiles`).send({
    validFrom,
    legalNature: '213-5',
    framework: 'ME',
    size: 'ME',
    taxRegime: 'SIMPLES_NACIONAL',
  });

it('registra autor, escopo, instante e requisição do cadastro da empresa', async () => {
  const target = await owner();
  const { tenantId, userId, companyId, requestId } = target;
  const rows = await events(tenantId);
  expect(rows).toEqual([
    expect.objectContaining({
      tenantId,
      userId,
      action: 'COMPANY_REGISTERED',
      subjectId: companyId,
      requestId,
      occurredAt: expect.any(Date),
    }),
  ]);
  expect(requestId).not.toBe(CLIENT_REQUEST_ID);
});

it('registra a mudança de perfil, mas não a tentativa recusada', async () => {
  const target = await owner();
  await changeProfile(target, '2020-01-01').expect(409);
  expect(await events(target.tenantId)).toHaveLength(1);
  const { headers } = await changeProfile(target, '2025-01-01').expect(201);
  const rows = await events(target.tenantId);
  expect(rows.map((row) => row.action)).toEqual(['COMPANY_REGISTERED', 'COMPANY_PROFILE_CHANGED']);
  expect(rows[1]?.requestId).toBe(headers['x-request-id']);
});

it('não pode ser alterado, apagado nem lido por outro tenant', async () => {
  const [ana, bia] = [await owner(), await owner()];
  for (const sql of ['UPDATE audit_event SET occurred_at = now()', 'DELETE FROM audit_event']) {
    await expect(
      test.database.withTenant(ana.tenantId, (tx) => tx.$executeRawUnsafe(sql)),
    ).rejects.toThrow(/permission/);
  }
  const rows = await events(bia.tenantId);
  expect(rows.map((row) => row.tenantId)).toEqual([bia.tenantId]);
});
