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

/** Empresa com uma conta aberta em 10/01/2025, uma categoria de receita e uma de despesa. */
async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const create = async (resource: string, body: object) =>
    (await person.http.post(`/v1/companies/${companyId}/${resource}`).send(body).expect(201)).body
      .id as string;
  return {
    person,
    companyId,
    tenantId,
    accountId: await create('financial-accounts', {
      name: 'Banco',
      kind: 'CHECKING',
      openingBalance: '0',
      openingDate: '2025-01-10',
    }),
    incomeId: await create('financial-categories', { name: 'Vendas', kind: 'INCOME' }),
    expenseId: await create('financial-categories', { name: 'Aluguel', kind: 'EXPENSE' }),
  };
}
type Owner = Awaited<ReturnType<typeof owner>>;

const url = ({ companyId }: Owner) => `/v1/companies/${companyId}/financial-entries`;

const sale = ({ accountId, incomeId }: Owner) => ({
  id: randomUUID() as string,
  accountId,
  categoryId: incomeId,
  amount: '100.10',
  description: 'Venda fictícia',
  competenceDate: '2024-12-20',
  paymentDate: '2025-01-10',
});

const post = (target: Owner, change: object = {}) =>
  target.person.http.post(url(target)).send({ ...sale(target), ...change });

const reverse = (target: Owner, id: string, reason = 'Valor errado') =>
  target.person.http.post(`${url(target)}/${id}/reversal`).send({ reason });

const month = async (target: Owner, value = '2025-01') =>
  (await target.person.http.get(url(target)).query({ month: value }).expect(200)).body as {
    income: string;
    expense: string;
    entries: { id: string; reversal: { reason: string } | null }[];
  };

const actions = (tenantId: string) =>
  test.database.withTenant(tenantId, async (tx) =>
    (
      await tx.auditEvent.findMany({
        where: { action: { in: ['FINANCIAL_ENTRY_CREATED', 'FINANCIAL_ENTRY_REVERSED'] } },
        orderBy: { occurredAt: 'asc' },
      })
    ).map(({ action, subjectId }) => [action, subjectId]),
  );

const archive = ({ person, companyId }: Owner, resource: string, id: string) =>
  person.http
    .patch(`/v1/companies/${companyId}/${resource}/${id}`)
    .send({ archived: true })
    .expect(200);

describe('lançamento', () => {
  it('guarda competência e pagamento separados, e o tipo vem da categoria', async () => {
    const target = await owner();
    const income = await post(target).expect(201);
    expect(income.body).toMatchObject({
      kind: 'INCOME',
      amount: '100.10',
      competenceDate: '2024-12-20',
      paymentDate: '2025-01-10',
      account: { name: 'Banco' },
      category: { name: 'Vendas' },
      reversal: null,
    });
    const expense = await post(target, { categoryId: target.expenseId, kind: 'INCOME' });
    expect(expense.body.kind).toBe('EXPENSE');
  });

  it('aparece só no mês do pagamento, com totais exatos', async () => {
    const target = await owner();
    await post(target, { amount: '0.10' }).expect(201);
    await post(target, { amount: '0.20', paymentDate: '2025-01-31' }).expect(201);
    await post(target, { amount: '5', paymentDate: '2025-02-01' }).expect(201);
    await post(target, { amount: '7', categoryId: target.expenseId }).expect(201);
    const january = await month(target);
    expect(january).toMatchObject({ income: '0.30', expense: '7.00' });
    expect(january.entries).toHaveLength(3);
    expect(await month(target, '2025-02')).toMatchObject({ income: '5.00', expense: '0.00' });
    expect(await month(target, '2024-12')).toEqual({
      income: '0.00',
      expense: '0.00',
      entries: [],
    });
  });

  it.each([
    [{ amount: '0' }],
    [{ amount: '-1' }],
    [{ amount: 1 }],
    [{ description: ' ' }],
    [{ paymentDate: '2999-01-01' }],
    [{ paymentDate: '2025-01-09' }],
    [{ competenceDate: '1999-12-31' }],
    [{ id: 'x' }],
  ])('recusa %j', async (invalid) => {
    const target = await owner();
    await post(target, invalid).expect(400);
    expect((await month(target)).entries).toEqual([]);
  });

  it('aceita pagamento no dia do saldo inicial e explica a recusa de um anterior', async () => {
    const target = await owner();
    await post(target, { paymentDate: '2025-01-10' }).expect(201);
    const { body } = await post(target, { paymentDate: '2025-01-09' }).expect(400);
    expect(body.message).toContain('10/01/2025');
  });

  it.each(['', '2025-13', '2025-1', '2025-01-01'])('recusa o mês %j', async (value) => {
    const target = await owner();
    await target.person.http.get(url(target)).query({ month: value }).expect(400);
  });

  it('conta ou categoria arquivada não recebe lançamento novo', async () => {
    const target = await owner();
    await archive(target, 'financial-categories', target.incomeId);
    await post(target).expect(409);
    await post(target, { categoryId: target.expenseId }).expect(201);
    await archive(target, 'financial-accounts', target.accountId);
    await post(target, { categoryId: target.expenseId }).expect(409);
  });
});

describe('repetição', () => {
  it('o mesmo pedido não duplica, mesmo simultâneo ou depois de arquivar a conta', async () => {
    const target = await owner();
    const { id } = sale(target);
    const responses = await Promise.all(Array.from({ length: 5 }, () => post(target, { id })));
    expect(responses.map(({ status }) => status)).toEqual([201, 201, 201, 201, 201]);
    await archive(target, 'financial-accounts', target.accountId);
    await post(target, { id }).expect(201);
    expect(await month(target)).toMatchObject({ income: '100.10', entries: [{ id }] });
    expect(await actions(target.tenantId)).toEqual([['FINANCIAL_ENTRY_CREATED', id]]);
  });

  it('o mesmo identificador com outros dados é recusado', async () => {
    const target = await owner();
    const { id } = sale(target);
    await post(target, { id }).expect(201);
    await post(target, { id, amount: '100.11' }).expect(409);
    expect((await month(target)).income).toBe('100.10');
  });
});

describe('estorno', () => {
  it('tira o lançamento dos totais, mas o mantém na lista com o motivo', async () => {
    const target = await owner();
    const { body } = await post(target).expect(201);
    await reverse(target, body.id).expect(200);
    const january = await month(target);
    expect(january.income).toBe('0.00');
    expect(january.entries).toEqual([
      { ...body, reversal: { reason: 'Valor errado', createdAt: expect.any(String) } },
    ]);
    expect(await actions(target.tenantId)).toEqual([
      ['FINANCIAL_ENTRY_CREATED', body.id],
      ['FINANCIAL_ENTRY_REVERSED', body.id],
    ]);
  });

  it('acontece uma vez só, mesmo com pedidos simultâneos', async () => {
    const target = await owner();
    const { body } = await post(target).expect(201);
    const responses = await Promise.all(
      ['a', 'b', 'c', 'd'].map((reason) => reverse(target, body.id, reason)),
    );
    expect(responses.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    const [first] = responses;
    for (const { body: view } of responses) expect(view).toEqual(first!.body);
    expect(await actions(target.tenantId)).toHaveLength(2);
  });

  it('exige motivo e funciona com a conta arquivada', async () => {
    const target = await owner();
    const { body } = await post(target).expect(201);
    await reverse(target, body.id, ' ').expect(400);
    await archive(target, 'financial-accounts', target.accountId);
    await reverse(target, body.id).expect(200);
  });
});

describe('garantias', () => {
  it('sem o registro de auditoria, não há lançamento nem estorno', async () => {
    const target = await owner();
    const { body } = await post(target).expect(201);
    const audit = test.app.get(AuditService, { strict: false });
    const record = vi.spyOn(audit, 'record').mockRejectedValue(new Error('falha simulada'));
    await post(target).expect(500);
    await reverse(target, body.id).expect(500);
    record.mockRestore();
    expect(await month(target)).toMatchObject({
      income: '100.10',
      entries: [{ id: body.id, reversal: null }],
    });
  });

  it('não aceita conta, categoria ou lançamento de outro cliente', async () => {
    const [victim, attacker] = [await owner(), await owner()];
    await post(attacker, { accountId: victim.accountId }).expect(404);
    await post(attacker, { categoryId: victim.incomeId }).expect(404);
    const { body } = await post(victim).expect(201);
    await reverse(attacker, body.id).expect(404);
    // O mesmo identificador em outro cliente é outro lançamento e não revela o primeiro.
    await post(attacker, { id: body.id, amount: '1' }).expect(201);
    expect((await month(victim)).income).toBe('100.10');
  });

  it('membro sem permissão não lê, não lança nem estorna', async () => {
    const target = await owner();
    const { body } = await post(target).expect(201);
    const member = await new Person(test).join();
    await member.ownTenant('MEMBER', target.tenantId);
    const guest = { ...target, person: member };
    await member.http.get(url(target)).query({ month: '2025-01' }).expect(403);
    await post(guest).expect(403);
    await reverse(guest, body.id).expect(403);
  });

  it('o banco recusa tipo diferente do da categoria, alteração e exclusão', async () => {
    const target = await owner();
    const { body } = await post(target).expect(201);
    const createdBy = await target.person.userId();
    const { companyId, tenantId, accountId, incomeId } = target;
    await expect(
      test.database.withTenant(tenantId, (tx) =>
        tx.financialEntry.create({
          data: {
            id: randomUUID(),
            tenantId,
            companyId,
            accountId,
            categoryId: incomeId,
            kind: 'EXPENSE',
            amount: '1',
            description: 'Tipo trocado',
            competenceDate: new Date('2025-01-10'),
            paymentDate: new Date('2025-01-10'),
            createdBy,
          },
        }),
      ),
    ).rejects.toMatchObject({ code: 'P2003' });
    for (const sql of [
      `UPDATE financial_entry SET amount = 1 WHERE id = '${body.id}'`,
      'DELETE FROM financial_entry',
      'DELETE FROM financial_entry_reversal',
    ]) {
      await expect(
        test.database.withTenant(tenantId, (tx) => tx.$executeRawUnsafe(sql)),
      ).rejects.toThrow(/permission/);
    }
  });
});
