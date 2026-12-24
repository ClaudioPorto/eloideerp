import { afterAll, beforeAll, expect, it } from 'vitest';
import { todayInBrazil } from '../src/shared/time/civil-date.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Obligation {
  obligation: string;
  period: string;
  dueDate: string;
  doneOn: string | null;
  status: string;
  sourceUrl: string;
}

/** A empresa de teste é MEI desde 15/03/2024. */
async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  return {
    person,
    companyId,
    tenantId,
    base,
    mark: (path: string, doneOn: unknown) =>
      person.http.put(`${base}/mei-obligations/${path}`).send({ doneOn }),
    list: async (year: number) =>
      (await person.http.get(`${base}/mei-obligations`).query({ year }).expect(200))
        .body as Obligation[],
  };
}

const audited = (tenantId: string) =>
  test.database.withTenant(tenantId, async (tx) => {
    const events = await tx.auditEvent.findMany({ orderBy: { occurredAt: 'asc' } });
    return events.map(({ action }) => action).filter((action) => action.startsWith('MEI_'));
  });

it('lista o que vence no ano, desde o mês em que a empresa abriu', async () => {
  const { list } = await owner();
  const first = await list(2024);
  expect(first).toHaveLength(9);
  expect(first[0]).toMatchObject({
    obligation: 'DAS',
    period: '2024-03-01',
    dueDate: '2024-04-22',
    doneOn: null,
    status: 'PAST_DUE',
  });
  const second = await list(2025);
  expect(second).toHaveLength(13);
  expect(second.find(({ obligation }) => obligation === 'DASN_SIMEI')).toMatchObject({
    period: '2024-01-01',
    dueDate: '2025-05-31',
    sourceUrl: expect.stringMatching(/^https:/) as string,
  });
  expect(await list(2023)).toEqual([]);
});

it('o que vence no futuro está no prazo', async () => {
  const { list } = await owner();
  const next = await list(Number(todayInBrazil().slice(0, 4)) + 1);
  expect(new Set(next.map(({ status }) => status))).toEqual(new Set(['PENDING']));
});

it('registra, corrige e desfaz, com auditoria só do que mudou', async () => {
  const { tenantId, mark, list } = await owner();
  const first = async () => (await list(2025))[0];
  await mark('DAS/2024-12-01', '2025-01-20').expect(204);
  await mark('DAS/2024-12-01', '2025-01-20').expect(204);
  expect(await first()).toMatchObject({ doneOn: '2025-01-20', status: 'DONE' });
  await mark('DAS/2024-12-01', '2025-01-21').expect(204);
  expect(await first()).toMatchObject({ doneOn: '2025-01-21' });
  await mark('DAS/2024-12-01', null).expect(204);
  await mark('DAS/2024-12-01', null).expect(204);
  expect(await first()).toMatchObject({ doneOn: null, status: 'PAST_DUE' });
  expect(await audited(tenantId)).toEqual([
    'MEI_OBLIGATION_MARKED',
    'MEI_OBLIGATION_MARKED',
    'MEI_OBLIGATION_UNMARKED',
  ]);
  await mark('DASN_SIMEI/2024-01-01', '2025-05-02').expect(204);
  expect((await list(2025)).filter(({ status }) => status === 'DONE')).toHaveLength(1);
});

it('quem deixou de ser MEI não tem DAS novo, mas ainda entrega a declaração', async () => {
  const { base, person, list } = await owner();
  await person.http
    .post(`${base}/profiles`)
    .send({
      validFrom: '2025-01-01',
      legalNature: '213-5',
      framework: 'ME',
      size: 'ME',
      taxRegime: 'SIMPLES_NACIONAL',
    })
    .expect(201);
  expect((await list(2025)).map(({ obligation, period }) => [obligation, period])).toEqual([
    ['DAS', '2024-12-01'],
    ['DASN_SIMEI', '2024-01-01'],
  ]);
  expect(await list(2026)).toEqual([]);
});

it('recusa período sem obrigação, dados inválidos e quem não tem permissão', async () => {
  const { base, tenantId, person, mark } = await owner();
  await mark('DAS/2024-02-01', '2025-01-20').expect(404);
  await mark('DASN_SIMEI/2024-02-01', '2025-01-20').expect(404);
  await mark('DAS/2024-12-15', '2025-01-20').expect(400);
  await mark('OUTRA/2024-12-01', '2025-01-20').expect(400);
  await mark('DAS/2024-12-01', '2099-01-20').expect(400);
  await mark('DAS/2024-12-01', undefined).expect(400);
  await person.http.get(`${base}/mei-obligations`).expect(400);
  expect(await audited(tenantId)).toEqual([]);

  const member = await new Person(test).join();
  await member.ownTenant('MEMBER', tenantId);
  await member.http.get(`${base}/mei-obligations`).query({ year: 2025 }).expect(403);
  await member.http
    .put(`${base}/mei-obligations/DAS/2024-12-01`)
    .send({ doneOn: '2025-01-20' })
    .expect(403);
});

it('o banco não permite apagar o registro', async () => {
  const { tenantId, mark } = await owner();
  await mark('DAS/2024-12-01', '2025-01-20').expect(204);
  await expect(
    test.database.withTenant(tenantId, (tx) =>
      tx.$executeRawUnsafe('DELETE FROM mei_obligation_record'),
    ),
  ).rejects.toThrow(/permission/);
});
