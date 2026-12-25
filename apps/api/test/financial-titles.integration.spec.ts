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

interface Title {
  id: string;
  status: string;
  amount: string;
  description: string;
  dueDate: string;
  installmentPlanId: string | null;
  openAmount: string;
  settlements: { id: string; amount: string; reversal: { reason: string } | null }[];
  cancellation: { reason: string } | null;
}

const base = ({ companyId }: Owner) => `/v1/companies/${companyId}`;

const post = (target: Owner, change: object = {}) =>
  target.person.http.post(`${base(target)}/financial-titles`).send({
    id: randomUUID(),
    categoryId: target.incomeId,
    amount: '100.10',
    description: 'Encomenda fictícia',
    competenceDate: '2025-01-05',
    dueDate: '2025-02-10',
    ...change,
  });

const newTitle = async (target: Owner, change: object = {}) =>
  (await post(target, change).expect(201)).body as Title;

const settle = (target: Owner, titleId: string, change: object = {}) =>
  target.person.http.post(`${base(target)}/financial-titles/${titleId}/settlements`).send({
    id: randomUUID(),
    accountId: target.accountId,
    amount: '100.10',
    paymentDate: '2025-01-20',
    ...change,
  });

const cancel = (target: Owner, titleId: string, reason = 'Lançado por engano') =>
  target.person.http
    .post(`${base(target)}/financial-titles/${titleId}/cancellation`)
    .send({ reason });

const postInstallments = (target: Owner, change: object = {}) =>
  target.person.http.post(`${base(target)}/financial-titles/installments`).send({
    id: randomUUID(),
    categoryId: target.incomeId,
    amount: '100',
    description: 'Encomenda fictícia',
    competenceDate: '2025-01-05',
    dueDate: '2025-01-31',
    installments: 3,
    ...change,
  });

const newInstallments = async (target: Owner, change: object = {}) =>
  (await postInstallments(target, change).expect(201)).body as Title[];

const cancelAll = (target: Owner, planId: string, reason = 'Lançado por engano') =>
  target.person.http
    .post(`${base(target)}/financial-titles/installments/${planId}/cancellation`)
    .send({ reason });

const reverse = (target: Owner, entryId: string) =>
  target.person.http
    .post(`${base(target)}/financial-entries/${entryId}/reversal`)
    .send({ reason: 'Valor errado' });

const list = async (target: Owner, month?: string) =>
  (
    await target.person.http
      .get(`${base(target)}/financial-titles`)
      .query(month ? { month } : {})
      .expect(200)
  ).body as { receivable: string; payable: string; titles: Title[] };

/** Entradas e saídas de janeiro de 2025, mês das baixas. */
const january = async (target: Owner) =>
  (
    await target.person.http
      .get(`${base(target)}/financial-entries`)
      .query({ month: '2025-01' })
      .expect(200)
  ).body as { income: string; expense: string; entries: { id: string; titleId: string | null }[] };

const actions = (tenantId: string) =>
  test.database.withTenant(tenantId, async (tx) =>
    (
      await tx.auditEvent.findMany({
        orderBy: { occurredAt: 'asc' },
      })
    )
      .map(({ action }) => action)
      .filter((action) => /ENTRY|TITLE|INSTALLMENTS/.test(action)),
  );

const archive = ({ person, companyId }: Owner, resource: string, id: string) =>
  person.http
    .patch(`/v1/companies/${companyId}/${resource}/${id}`)
    .send({ archived: true })
    .expect(200);

describe('título', () => {
  it('fica em aberto sem movimentar o caixa, e o tipo vem da categoria', async () => {
    const target = await owner();
    const receivable = await post(target).expect(201);
    expect(receivable.body).toMatchObject({
      kind: 'INCOME',
      status: 'OPEN',
      amount: '100.10',
      openAmount: '100.10',
      competenceDate: '2025-01-05',
      dueDate: '2025-02-10',
      category: { name: 'Vendas' },
      settlements: [],
      cancellation: null,
    });
    const payable = await post(target, { categoryId: target.expenseId, kind: 'INCOME' });
    expect(payable.body.kind).toBe('EXPENSE');
    expect(await january(target)).toEqual({ income: '0.00', expense: '0.00', entries: [] });
    expect(await actions(target.tenantId)).toEqual([
      'FINANCIAL_TITLE_CREATED',
      'FINANCIAL_TITLE_CREATED',
    ]);
  });

  it.each([
    [{ amount: '0' }],
    [{ amount: '10.001' }],
    [{ amount: 1 }],
    [{ description: ' ' }],
    [{ dueDate: '2025-02-30' }],
    [{ dueDate: '2100-01-01' }],
    [{ competenceDate: '1999-12-31' }],
    [{ id: 'x' }],
  ])('recusa %j', async (invalid) => {
    const target = await owner();
    await post(target, invalid).expect(400);
    expect((await list(target)).titles).toEqual([]);
  });

  it('categoria arquivada não recebe título novo, mas o antigo ainda pode ser baixado', async () => {
    const target = await owner();
    const { id } = await newTitle(target);
    await archive(target, 'financial-categories', target.incomeId);
    await post(target).expect(409);
    await settle(target, id).expect(201);
  });

  it('o mesmo pedido simultâneo não duplica, e com outros dados é recusado', async () => {
    const target = await owner();
    const id = randomUUID();
    const responses = await Promise.all(Array.from({ length: 5 }, () => post(target, { id })));
    expect(responses.map(({ status }) => status)).toEqual([201, 201, 201, 201, 201]);
    expect(await list(target)).toMatchObject({ receivable: '100.10', titles: [{ id }] });
    await post(target, { id, dueDate: '2025-02-11' }).expect(409);
    expect(await actions(target.tenantId)).toEqual(['FINANCIAL_TITLE_CREATED']);
  });
});

describe('lista', () => {
  it('mostra os em aberto por vencimento, com o que falta receber e pagar', async () => {
    const target = await owner();
    const late = await newTitle(target, { amount: '0.30', dueDate: '2025-03-01' });
    const early = await newTitle(target, { amount: '0.20', dueDate: '2024-12-31' });
    const payable = await newTitle(target, { categoryId: target.expenseId, amount: '7' });
    const settled = await newTitle(target);
    const cancelled = await newTitle(target);
    await settle(target, late.id, { amount: '0.10' }).expect(201);
    await settle(target, settled.id).expect(201);
    await cancel(target, cancelled.id).expect(200);

    const open = await list(target);
    expect(open).toMatchObject({ receivable: '0.40', payable: '7.00' });
    expect(open.titles.map(({ id }) => id)).toEqual([early.id, payable.id, late.id]);
  });

  it('por mês, mostra todos os que vencem nele, inclusive liquidados e cancelados', async () => {
    const target = await owner();
    const settled = await newTitle(target, { dueDate: '2025-02-01' });
    const cancelled = await newTitle(target, { dueDate: '2025-02-28' });
    await newTitle(target, { dueDate: '2025-03-01' });
    await settle(target, settled.id).expect(201);
    await cancel(target, cancelled.id).expect(200);
    const february = await list(target, '2025-02');
    expect(february).toMatchObject({ receivable: '0.00', payable: '0.00' });
    expect(february.titles.map(({ id, status }) => [id, status])).toEqual([
      [settled.id, 'SETTLED'],
      [cancelled.id, 'CANCELLED'],
    ]);
    await target.person.http
      .get(`${base(target)}/financial-titles`)
      .query({ month: '2025-13' })
      .expect(400);
  });
});

describe('baixa', () => {
  it('parcial reduz o valor em aberto; a última liquida, e o caixa recebe o total', async () => {
    const target = await owner();
    const { id } = await newTitle(target);
    const partial = await settle(target, id, { amount: '33.37' }).expect(201);
    expect(partial.body).toMatchObject({ status: 'OPEN', openAmount: '66.73' });
    const full = await settle(target, id, { amount: '66.73' }).expect(201);
    expect(full.body).toMatchObject({ status: 'SETTLED', openAmount: '0.00' });
    expect(full.body.settlements).toHaveLength(2);

    const { income, entries } = await january(target);
    expect(income).toBe('100.10');
    expect(entries).toHaveLength(2);
    // O lançamento herda do título o que serve para apurar o resultado.
    for (const entry of entries) {
      expect(entry).toMatchObject({
        titleId: id,
        kind: 'INCOME',
        category: { id: target.incomeId },
        competenceDate: '2025-01-05',
        paymentDate: '2025-01-20',
      });
    }
  });

  it('não passa do valor em aberto', async () => {
    const target = await owner();
    const { id } = await newTitle(target);
    const above = await settle(target, id, { amount: '100.11' }).expect(409);
    expect(above.body.message).toContain('R$ 100,10');
    await settle(target, id).expect(201);
    await settle(target, id, { amount: '0.01' }).expect(409);
    expect((await january(target)).income).toBe('100.10');
  });

  it('baixas diferentes e simultâneas não passam do valor em aberto', async () => {
    const target = await owner();
    const { id } = await newTitle(target, { amount: '100' });
    const responses = await Promise.all(
      Array.from({ length: 6 }, () => settle(target, id, { amount: '40' })),
    );
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 201, 409, 409, 409, 409]);
    expect((await january(target)).income).toBe('80.00');
    expect((await list(target)).receivable).toBe('20.00');
  });

  it('o mesmo pedido não baixa de novo, mesmo simultâneo ou já liquidado', async () => {
    const target = await owner();
    const title = await newTitle(target);
    const id = randomUUID();
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => settle(target, title.id, { id })),
    );
    expect(responses.map(({ status }) => status)).toEqual([201, 201, 201, 201, 201]);
    for (const { body } of responses) {
      expect(body).toMatchObject({ status: 'SETTLED', settlements: [{ id }] });
    }
    expect((await january(target)).income).toBe('100.10');
    expect(await actions(target.tenantId)).toEqual([
      'FINANCIAL_TITLE_CREATED',
      'FINANCIAL_ENTRY_CREATED',
    ]);
  });

  it('o mesmo identificador não serve para outro valor, outro título nem lançamento avulso', async () => {
    const target = await owner();
    const [first, second] = [await newTitle(target), await newTitle(target)];
    const id = randomUUID();
    const simultaneous = await Promise.all([
      settle(target, first.id, { id, amount: '10' }),
      settle(target, second.id, { id, amount: '10' }),
    ]);
    expect(simultaneous.map(({ status }) => status).sort()).toEqual([201, 409]);
    await settle(target, first.id, { id, amount: '11' }).expect(409);
    await target.person.http
      .post(`${base(target)}/financial-entries`)
      .send({
        id,
        accountId: target.accountId,
        categoryId: target.incomeId,
        amount: '10',
        description: 'Encomenda fictícia',
        competenceDate: '2025-01-05',
        paymentDate: '2025-01-20',
      })
      .expect(409);
    expect((await january(target)).income).toBe('10.00');
  });

  it.each([
    [{ amount: '0' }, 400],
    [{ paymentDate: '2999-01-01' }, 400],
    [{ paymentDate: '2025-01-09' }, 400],
    [{ accountId: randomUUID() }, 404],
  ])('recusa %j', async (invalid, status) => {
    const target = await owner();
    const { id } = await newTitle(target);
    await settle(target, id, invalid).expect(status);
    expect(await list(target)).toMatchObject({ receivable: '100.10' });
  });

  it('conta arquivada não recebe baixa', async () => {
    const target = await owner();
    const { id } = await newTitle(target);
    await archive(target, 'financial-accounts', target.accountId);
    await settle(target, id).expect(409);
  });
});

describe('estorno da baixa', () => {
  it('reabre o título, tira o valor do caixa e permite baixar de novo', async () => {
    const target = await owner();
    const { id } = await newTitle(target);
    const { body } = await settle(target, id).expect(201);
    await reverse(target, body.settlements[0].id).expect(200);
    const open = await list(target);
    expect(open).toMatchObject({
      receivable: '100.10',
      titles: [{ id, status: 'OPEN', settlements: [{ reversal: { reason: 'Valor errado' } }] }],
    });
    expect((await january(target)).income).toBe('0.00');
    await settle(target, id).expect(201);
    expect((await january(target)).income).toBe('100.10');
  });
});

describe('juros, multa e desconto', () => {
  const entryOf = async (target: Owner) => (await january(target)).entries[0]!.id;

  it('os juros entram no caixa e não abatem; o desconto abate e não entra no caixa', async () => {
    const target = await owner();
    const late = await newTitle(target, { amount: '100' });
    const paidLate = await settle(target, late.id, { amount: '53.50', lateFee: '3.50' }).expect(
      201,
    );
    expect(paidLate.body).toMatchObject({
      status: 'OPEN',
      openAmount: '50.00',
      settlements: [{ amount: '53.50', lateFee: '3.50', discount: '0.00' }],
    });
    const rest = await settle(target, late.id, { amount: '45.01', discount: '4.99' }).expect(201);
    expect(rest.body).toMatchObject({ status: 'SETTLED', openAmount: '0.00' });
    expect((await january(target)).income).toBe('98.51');
    expect((await list(target)).titles).toEqual([]);
  });

  it('o estorno desfaz o ajuste junto com o pagamento', async () => {
    const target = await owner();
    const { id } = await newTitle(target, { amount: '100' });
    await settle(target, id, { amount: '92', lateFee: '2', discount: '10' }).expect(201);
    expect((await list(target)).titles).toEqual([]);
    await reverse(target, await entryOf(target)).expect(200);
    expect(await list(target)).toMatchObject({
      receivable: '100.00',
      titles: [{ status: 'OPEN', openAmount: '100.00' }],
    });
  });

  it('o abatimento não passa do valor em aberto, mesmo que o dinheiro caiba', async () => {
    const target = await owner();
    const { id } = await newTitle(target, { amount: '100' });
    await settle(target, id, { amount: '95', discount: '5.01' }).expect(409);
    const missing = await settle(target, id, { amount: '105' }).expect(409);
    expect(missing.body.message).toContain('Se houve juros ou multa');
    await settle(target, id, { amount: '105', lateFee: '5' }).expect(201);
  });

  it.each([
    [{ lateFee: '-1' }],
    [{ discount: '-1' }],
    [{ lateFee: '0.001' }],
    [{ lateFee: 1 }],
    [{ amount: '5', lateFee: '5' }],
    [{ amount: '5', lateFee: '6', discount: '10' }],
  ])('recusa %j', async (invalid) => {
    const target = await owner();
    const { id } = await newTitle(target);
    await settle(target, id, invalid).expect(400);
    expect((await january(target)).entries).toEqual([]);
  });

  it('o mesmo identificador não serve para outro ajuste', async () => {
    const target = await owner();
    const title = await newTitle(target, { amount: '100' });
    const data = { id: randomUUID(), amount: '50', lateFee: '1', discount: '2' };
    await settle(target, title.id, data).expect(201);
    await settle(target, title.id, data).expect(201);
    await settle(target, title.id, { ...data, lateFee: '2' }).expect(409);
    await settle(target, title.id, { ...data, discount: '1' }).expect(409);
    expect((await list(target)).receivable).toBe('49.00');
  });

  it('o banco recusa ajuste em lançamento que não é baixa', async () => {
    const target = await owner();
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
            kind: 'INCOME',
            amount: '10',
            lateFee: '1',
            description: 'Venda à vista',
            competenceDate: new Date('2025-01-20'),
            paymentDate: new Date('2025-01-20'),
            createdBy,
          },
        }),
      ),
    ).rejects.toThrow(/financial_entry_adjustments/);
  });
});

describe('cancelamento', () => {
  it('encerra o título uma vez só, com o motivo, e impede baixas', async () => {
    const target = await owner();
    const { id } = await newTitle(target);
    await cancel(target, id, ' ').expect(400);
    const responses = await Promise.all(
      ['a', 'b', 'c'].map((reason) => cancel(target, id, reason)),
    );
    expect(responses.map(({ status }) => status)).toEqual([200, 200, 200]);
    for (const { body } of responses) {
      expect(body).toEqual(responses[0]!.body);
      expect(body).toMatchObject({ status: 'CANCELLED', openAmount: '0.00' });
    }
    await settle(target, id).expect(409);
    expect(await actions(target.tenantId)).toEqual([
      'FINANCIAL_TITLE_CREATED',
      'FINANCIAL_TITLE_CANCELLED',
    ]);
  });

  it('exige estornar as baixas antes', async () => {
    const target = await owner();
    const { id } = await newTitle(target);
    const { body } = await settle(target, id, { amount: '10' }).expect(201);
    await cancel(target, id).expect(409);
    await reverse(target, body.settlements[0].id).expect(200);
    await cancel(target, id).expect(200);
  });

  it('simultâneo a uma baixa, só um dos dois acontece', async () => {
    const target = await owner();
    for (let round = 0; round < 3; round++) {
      const { id } = await newTitle(target);
      const [settled, cancelled] = await Promise.all([settle(target, id), cancel(target, id)]);
      expect([
        [201, 409],
        [409, 200],
      ]).toContainEqual([settled.status, cancelled.status]);
    }
  });
});

describe('parcelas', () => {
  it('dividem o valor exato, vencem uma por mês e contam inteiras no mês da venda', async () => {
    const target = await owner();
    const id = randomUUID();
    const titles = await newInstallments(target, { id });
    expect(titles[0]!.id).toBe(id);
    expect(
      titles.map(({ description, amount, dueDate }) => [description, amount, dueDate]),
    ).toEqual([
      ['Encomenda fictícia (1/3)', '33.34', '2025-01-31'],
      ['Encomenda fictícia (2/3)', '33.33', '2025-02-28'],
      ['Encomenda fictícia (3/3)', '33.33', '2025-03-31'],
    ]);
    expect(titles.map(({ installmentPlanId }) => installmentPlanId)).toEqual([id, id, id]);
    expect(await list(target)).toMatchObject({ receivable: '100.00', titles });
    expect((await january(target)).entries).toEqual([]);
    const result = await target.person.http
      .get(`${base(target)}/financial-result`)
      .query({ month: '2025-01' })
      .expect(200);
    expect(result.body).toMatchObject({ income: '100.00', result: '100.00' });
    expect(await actions(target.tenantId)).toEqual(['FINANCIAL_INSTALLMENTS_CREATED']);
    expect((await newTitle(target)).installmentPlanId).toBeNull();
  });

  it.each([
    [{ installments: 1 }],
    [{ installments: 61 }],
    [{ installments: 2.5 }],
    [{ installments: '3' }],
    [{ amount: '0.02' }],
    [{ amount: '10.001' }],
    [{ dueDate: 'x' }],
    [{ dueDate: '2099-11-30' }],
  ])('recusa %j', async (invalid) => {
    const target = await owner();
    await postInstallments(target, invalid).expect(400);
    expect((await list(target)).titles).toEqual([]);
  });

  it('o mesmo pedido simultâneo não duplica, e com outros dados é recusado', async () => {
    const target = await owner();
    const id = randomUUID();
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => postInstallments(target, { id })),
    );
    for (const { status, body } of responses) {
      expect(status).toBe(201);
      expect(body).toEqual(responses[0]!.body);
    }
    expect((await list(target)).titles).toHaveLength(3);
    await postInstallments(target, { id, installments: 4 }).expect(409);
    await postInstallments(target, { id, amount: '100.01' }).expect(409);
    // Quem perdeu a resposta e mudou de ideia entre parcelar ou não também não duplica.
    await post(target, { id, amount: '100' }).expect(409);
    const single = await newTitle(target);
    await postInstallments(target, { id: single.id }).expect(409);
    expect((await list(target)).receivable).toBe('200.10');
  });

  it('cada uma recebe a própria baixa', async () => {
    const target = await owner();
    const [first] = await newInstallments(target);
    await settle(target, first!.id, { amount: '33.34' }).expect(201);
    expect(await list(target)).toMatchObject({
      receivable: '66.66',
      titles: [{ dueDate: '2025-02-28' }, { dueDate: '2025-03-31' }],
    });
    expect((await january(target)).entries).toMatchObject([
      { description: 'Encomenda fictícia (1/3)' },
    ]);
  });

  it('são canceladas juntas, com o motivo, sem mexer nas já canceladas', async () => {
    const target = await owner();
    const [first, second] = await newInstallments(target);
    const planId = first!.id;
    await cancelAll(target, planId, ' ').expect(400);
    await cancel(target, second!.id, 'Desistência').expect(200);
    const responses = await Promise.all([cancelAll(target, planId), cancelAll(target, planId)]);
    for (const { status, body } of responses) {
      expect(status).toBe(200);
      expect((body as Title[]).map(({ cancellation }) => cancellation?.reason)).toEqual([
        'Lançado por engano',
        'Desistência',
        'Lançado por engano',
      ]);
    }
    expect((await list(target)).titles).toEqual([]);
    expect(await actions(target.tenantId)).toEqual([
      'FINANCIAL_INSTALLMENTS_CREATED',
      'FINANCIAL_TITLE_CANCELLED',
      'FINANCIAL_INSTALLMENTS_CANCELLED',
    ]);
  });

  it('com uma delas paga, nenhuma é cancelada junto', async () => {
    const target = await owner();
    const [first, second] = await newInstallments(target);
    const { body } = await settle(target, second!.id, { amount: '1' }).expect(201);
    await cancelAll(target, first!.id).expect(409);
    expect((await list(target)).titles).toHaveLength(3);
    await reverse(target, body.settlements[0].id).expect(200);
    await cancelAll(target, first!.id).expect(200);
  });

  it('cancelar todas junto com uma baixa: só um dos dois acontece', async () => {
    const target = await owner();
    for (let round = 0; round < 3; round++) {
      const [first, , third] = await newInstallments(target);
      const [settled, cancelled] = await Promise.all([
        settle(target, third!.id, { amount: '33.33' }),
        cancelAll(target, first!.id),
      ]);
      expect([
        [201, 409],
        [409, 200],
      ]).toContainEqual([settled.status, cancelled.status]);
    }
  });

  it('sem o registro de auditoria, nenhuma é gravada nem cancelada', async () => {
    const target = await owner();
    const [first] = await newInstallments(target);
    const audit = test.app.get(AuditService, { strict: false });
    const record = vi.spyOn(audit, 'record').mockRejectedValue(new Error('falha simulada'));
    await postInstallments(target).expect(500);
    await cancelAll(target, first!.id).expect(500);
    record.mockRestore();
    expect((await list(target)).titles).toHaveLength(3);
  });

  it('membro sem permissão não parcela nem cancela', async () => {
    const target = await owner();
    const [first] = await newInstallments(target);
    const member = await new Person(test).join();
    await member.ownTenant('MEMBER', target.tenantId);
    const guest = { ...target, person: member };
    await postInstallments(guest).expect(403);
    await cancelAll(guest, first!.id).expect(403);
  });
});

describe('garantias', () => {
  it('sem o registro de auditoria, não há título, baixa nem cancelamento', async () => {
    const target = await owner();
    const { id } = await newTitle(target);
    const audit = test.app.get(AuditService, { strict: false });
    const record = vi.spyOn(audit, 'record').mockRejectedValue(new Error('falha simulada'));
    await post(target).expect(500);
    await settle(target, id).expect(500);
    await cancel(target, id).expect(500);
    record.mockRestore();
    expect(await list(target)).toMatchObject({
      receivable: '100.10',
      titles: [{ id, settlements: [], cancellation: null }],
    });
  });

  it('não aceita categoria, conta ou título de outro cliente', async () => {
    const [victim, attacker] = [await owner(), await owner()];
    await post(attacker, { categoryId: victim.incomeId }).expect(404);
    const { id } = await newTitle(victim);
    await settle(attacker, id).expect(404);
    await cancel(attacker, id).expect(404);
    const own = await newTitle(attacker);
    await settle(attacker, own.id, { accountId: victim.accountId }).expect(404);
    expect((await list(victim)).receivable).toBe('100.10');
  });

  it('membro sem permissão não lê, não cadastra, não baixa nem cancela', async () => {
    const target = await owner();
    const { id } = await newTitle(target);
    const member = await new Person(test).join();
    await member.ownTenant('MEMBER', target.tenantId);
    const guest = { ...target, person: member };
    await member.http.get(`${base(target)}/financial-titles`).expect(403);
    await post(guest).expect(403);
    await settle(guest, id).expect(403);
    await cancel(guest, id).expect(403);
  });

  it('o banco recusa baixa com competência diferente da do título, alteração e exclusão', async () => {
    const target = await owner();
    const { id } = await newTitle(target);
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
            titleId: id,
            kind: 'INCOME',
            amount: '1',
            description: 'Competência trocada',
            competenceDate: new Date('2025-01-06'),
            paymentDate: new Date('2025-01-20'),
            createdBy,
          },
        }),
      ),
    ).rejects.toMatchObject({ code: 'P2003' });
    for (const sql of [
      'UPDATE financial_title SET amount = 1',
      'DELETE FROM financial_title',
      'DELETE FROM financial_title_cancellation',
    ]) {
      await expect(
        test.database.withTenant(tenantId, (tx) => tx.$executeRawUnsafe(sql)),
      ).rejects.toThrow(/permission/);
    }
  });
});
