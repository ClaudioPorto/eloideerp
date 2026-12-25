import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuditService } from '../src/modules/platform/index.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

/** Empresa com o banco aberto em 10/01/2025, com 100,00, e o caixa em 20/01/2025, com 5,00. */
async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const account = async (name: string, openingBalance: string, openingDate: string) =>
    (
      await person.http
        .post(`/v1/companies/${companyId}/financial-accounts`)
        .send({ name, kind: 'CHECKING', openingBalance, openingDate })
        .expect(201)
    ).body.id as string;
  return {
    person,
    companyId,
    tenantId,
    bank: await account('Banco', '100', '2025-01-10'),
    cash: await account('Caixa', '5', '2025-01-20'),
  };
}
type Owner = Awaited<ReturnType<typeof owner>>;

const url = ({ companyId }: Owner) => `/v1/companies/${companyId}/financial-transfers`;

const post = (target: Owner, change: object = {}) =>
  target.person.http.post(url(target)).send({
    id: randomUUID(),
    fromAccountId: target.bank,
    toAccountId: target.cash,
    amount: '30.10',
    transferDate: '2025-01-31',
    ...change,
  });

const reverse = (target: Owner, id: string, reason = 'Valor errado') =>
  target.person.http.post(`${url(target)}/${id}/reversal`).send({ reason });

interface Balance {
  opening: string;
  income: string;
  expense: string;
  closing: string;
}
type AccountBalance = Balance & { transferredIn: string; transferredOut: string };

const get = async <T>({ person, companyId }: Owner, resource: string) =>
  (await person.http.get(`/v1/companies/${companyId}/financial-${resource}`).expect(200)).body as T;

const month = (target: Owner, value = '2025-01') =>
  get<object[]>(target, `transfers?month=${value}`);
const flow = (target: Owner, value = '2025-01') =>
  get<{ total: Balance; accounts: AccountBalance[] }>(target, `cash-flow?month=${value}`);

const archive = ({ person, companyId }: Owner, id: string) =>
  person.http
    .patch(`/v1/companies/${companyId}/financial-accounts/${id}`)
    .send({ archived: true })
    .expect(200);

const actions = (tenantId: string) =>
  test.database.withTenant(tenantId, async (tx) =>
    (
      await tx.auditEvent.findMany({
        where: { action: { in: ['FINANCIAL_TRANSFER_CREATED', 'FINANCIAL_TRANSFER_REVERSED'] } },
        orderBy: { occurredAt: 'asc' },
      })
    ).map(({ action, subjectId }) => [action, subjectId]),
  );

describe('transferência', () => {
  it('muda o saldo das duas contas e não o total, nem receita, despesa ou lançamentos', async () => {
    const target = await owner();
    const { body } = await post(target).expect(201);
    expect(body).toEqual({
      id: expect.any(String),
      amount: '30.10',
      transferDate: '2025-01-31',
      from: { id: target.bank, name: 'Banco' },
      to: { id: target.cash, name: 'Caixa' },
      reversal: null,
    });
    expect(await flow(target)).toMatchObject({
      total: { opening: '105.00', income: '0.00', expense: '0.00', closing: '105.00' },
      accounts: [
        { opening: '100.00', transferredIn: '0.00', transferredOut: '30.10', closing: '69.90' },
        { opening: '5.00', transferredIn: '30.10', transferredOut: '0.00', closing: '35.10' },
      ],
    });
    expect(await flow(target, '2025-02')).toMatchObject({
      total: { opening: '105.00', closing: '105.00' },
      accounts: [
        { opening: '69.90', transferredOut: '0.00', closing: '69.90' },
        { opening: '35.10', transferredIn: '0.00', closing: '35.10' },
      ],
    });
    expect(await get<object>(target, 'result?month=2025-01')).toMatchObject({
      income: '0.00',
      expense: '0.00',
      categories: [],
    });
    expect((await get<{ entries: object[] }>(target, 'entries?month=2025-01')).entries).toEqual([]);
    expect(await month(target)).toEqual([body]);
    expect(await month(target, '2025-02')).toEqual([]);
  });

  it('soma idas e voltas entre as mesmas contas', async () => {
    const target = await owner();
    await post(target, { amount: '0.10' }).expect(201);
    await post(target, { amount: '0.20' }).expect(201);
    await post(target, {
      amount: '1',
      fromAccountId: target.cash,
      toAccountId: target.bank,
    }).expect(201);
    expect((await flow(target)).accounts).toMatchObject([
      { transferredIn: '1.00', transferredOut: '0.30', closing: '100.70' },
      { transferredIn: '0.30', transferredOut: '1.00', closing: '4.30' },
    ]);
  });

  it.each([
    [{ amount: '0' }],
    [{ amount: '-1' }],
    [{ amount: '1.001' }],
    [{ transferDate: '2999-01-01' }],
    [{ transferDate: '' }],
    [{ toAccountId: '' }],
    [{ id: 'x' }],
  ])('recusa %j', async (invalid) => {
    const target = await owner();
    await post(target, invalid).expect(400);
    expect(await month(target)).toEqual([]);
  });

  it('exige duas contas diferentes', async () => {
    const target = await owner();
    for (const toAccountId of [target.bank, target.bank.toUpperCase()]) {
      const { body } = await post(target, { toAccountId }).expect(400);
      expect(body.message).toContain('duas contas diferentes');
    }
  });

  it('respeita o saldo inicial e o arquivamento das duas contas', async () => {
    const target = await owner();
    const early = await post(target, { transferDate: '2025-01-19' }).expect(400);
    expect(early.body.message).toContain('conta Caixa, de 20/01/2025');
    await post(target, { transferDate: '2025-01-20' }).expect(201);
    await archive(target, target.cash);
    const archived = await post(target).expect(409);
    expect(archived.body.message).toContain('Caixa está arquivada');
    await post(target, { fromAccountId: target.cash, toAccountId: target.bank }).expect(409);
  });
});

describe('repetição', () => {
  it('o mesmo pedido não duplica, mesmo simultâneo ou depois de arquivar a conta', async () => {
    const target = await owner();
    const id = randomUUID();
    const responses = await Promise.all(Array.from({ length: 5 }, () => post(target, { id })));
    expect(responses.map(({ status }) => status)).toEqual([201, 201, 201, 201, 201]);
    await archive(target, target.bank);
    await post(target, { id }).expect(201);
    expect(await month(target)).toHaveLength(1);
    expect(await actions(target.tenantId)).toEqual([['FINANCIAL_TRANSFER_CREATED', id]]);
  });

  it('o mesmo identificador com outros dados é recusado', async () => {
    const target = await owner();
    const id = randomUUID();
    await post(target, { id }).expect(201);
    await post(target, { id, amount: '30.11' }).expect(409);
    await post(target, { id, fromAccountId: target.cash, toAccountId: target.bank }).expect(409);
  });
});

describe('estorno', () => {
  it('devolve os saldos e mantém a transferência na lista com o motivo', async () => {
    const target = await owner();
    const { body } = await post(target).expect(201);
    await reverse(target, body.id, ' ').expect(400);
    await archive(target, target.cash);
    await reverse(target, body.id).expect(200);
    expect((await flow(target)).accounts).toMatchObject([
      { transferredOut: '0.00', closing: '100.00' },
      { transferredIn: '0.00', closing: '5.00' },
    ]);
    expect((await flow(target, '2025-02')).accounts).toMatchObject([
      { opening: '100.00' },
      { opening: '5.00' },
    ]);
    expect(await month(target)).toEqual([
      { ...body, reversal: { reason: 'Valor errado', createdAt: expect.any(String) } },
    ]);
  });

  it('acontece uma vez só, mesmo com pedidos simultâneos', async () => {
    const target = await owner();
    const { body } = await post(target).expect(201);
    const responses = await Promise.all(
      ['a', 'b', 'c', 'd'].map((reason) => reverse(target, body.id, reason)),
    );
    const [first] = responses;
    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(response.body).toEqual(first!.body);
    }
    expect(await actions(target.tenantId)).toEqual([
      ['FINANCIAL_TRANSFER_CREATED', body.id],
      ['FINANCIAL_TRANSFER_REVERSED', body.id],
    ]);
  });
});

describe('garantias', () => {
  it('sem o registro de auditoria, não há transferência nem estorno', async () => {
    const target = await owner();
    const { body } = await post(target).expect(201);
    const audit = test.app.get(AuditService, { strict: false });
    const record = vi.spyOn(audit, 'record').mockRejectedValue(new Error('falha simulada'));
    await post(target).expect(500);
    await reverse(target, body.id).expect(500);
    record.mockRestore();
    expect(await month(target)).toEqual([body]);
  });

  it('não aceita conta nem transferência de outro cliente', async () => {
    const [victim, attacker] = [await owner(), await owner()];
    await post(attacker, { toAccountId: victim.cash }).expect(404);
    await post(attacker, { fromAccountId: victim.bank }).expect(404);
    const { body } = await post(victim).expect(201);
    await reverse(attacker, body.id).expect(404);
    expect(await month(victim)).toEqual([body]);
  });

  it('membro sem permissão não lê, não transfere nem estorna', async () => {
    const target = await owner();
    const { body } = await post(target).expect(201);
    const member = await new Person(test).join();
    await member.ownTenant('MEMBER', target.tenantId);
    const guest = { ...target, person: member };
    await member.http.get(`${url(target)}?month=2025-01`).expect(403);
    await post(guest).expect(403);
    await reverse(guest, body.id).expect(403);
  });

  it('o banco recusa conta repetida, alteração e exclusão', async () => {
    const target = await owner();
    await post(target).expect(201);
    const createdBy = await target.person.userId();
    const { companyId, tenantId, bank } = target;
    await expect(
      test.database.withTenant(tenantId, (tx) =>
        tx.financialTransfer.create({
          data: {
            id: randomUUID(),
            tenantId,
            companyId,
            fromAccountId: bank,
            toAccountId: bank,
            amount: '1',
            transferDate: new Date('2025-01-31'),
            createdBy,
          },
        }),
      ),
    ).rejects.toThrow(/financial_transfer_accounts/);
    for (const sql of [
      'UPDATE financial_transfer SET amount = 1',
      'DELETE FROM financial_transfer',
      'DELETE FROM financial_transfer_reversal',
    ]) {
      await expect(
        test.database.withTenant(tenantId, (tx) => tx.$executeRawUnsafe(sql)),
      ).rejects.toThrow(/permission/);
    }
  });
});
