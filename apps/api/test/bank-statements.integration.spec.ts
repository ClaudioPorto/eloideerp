import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuditService } from '../src/modules/platform/index.ts';
import { addDays, todayInBrazil } from '../src/shared/time/civil-date.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

/** Empresa com o banco aberto em 10/01/2025, com 100,00, um caixa e duas categorias. */
async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const create = async (resource: string, body: object) =>
    (await person.http.post(`/v1/companies/${companyId}/${resource}`).send(body).expect(201)).body
      .id as string;
  const account = (name: string, kind: string, openingBalance: string) =>
    create('financial-accounts', { name, kind, openingBalance, openingDate: '2025-01-10' });
  return {
    person,
    companyId,
    tenantId,
    create,
    bank: await account('Banco', 'CHECKING', '100'),
    cash: await account('Caixa', 'CASH', '0'),
    sales: await create('financial-categories', { name: 'Vendas', kind: 'INCOME' }),
    costs: await create('financial-categories', { name: 'Combustível', kind: 'EXPENSE' }),
  };
}
type Owner = Awaited<ReturnType<typeof owner>>;

interface Movement {
  id: string;
  date: string;
  amount: string;
  description: string;
}
interface Line extends Movement {
  status: string;
  record: (Movement & { kind: string }) | null;
  suggestedId: string | null;
  records: (Movement & { kind: string })[];
  titles: Movement[];
}
interface Review {
  statements: { id: string; startDate: string; endDate: string; lineCount: number }[];
  pendingCount: number;
  balance: { date: string; bank: string; recorded: string; difference: string } | null;
  lines: Line[];
  missing: Movement[];
}

const url = ({ companyId }: Owner) => `/v1/companies/${companyId}/bank-statements`;

const line = (amount: string, description = 'Pix', date = '2025-01-15') => ({
  date,
  amount,
  description,
});

const send = (target: Owner, lines: object[], change: object = {}) =>
  target.person.http
    .post(url(target))
    .send({ id: randomUUID(), accountId: target.bank, lines, ...change });

const review = async (target: Owner, query = '', accountId = target.bank) =>
  (await target.person.http.get(`${url(target)}?accountId=${accountId}${query}`).expect(200))
    .body as Review;

const only = async (target: Owner) => (await review(target)).lines[0]!;

const answer = (target: Owner, lineId: string, action: string, body: object) =>
  target.person.http.post(`${url(target)}/lines/${lineId}/${action}`).send(body);

const match = (target: Owner, matches: object[]) =>
  target.person.http.post(`${url(target)}/matches`).send({ matches });

const entry = (target: Owner, amount: string, change: object = {}) =>
  target.create('financial-entries', {
    ...{ id: randomUUID(), accountId: target.bank, categoryId: target.costs, amount },
    ...{ description: 'Posto', competenceDate: '2025-01-14', paymentDate: '2025-01-14' },
    ...change,
  });

const reverse = (target: Owner, id: string) =>
  target.person.http
    .post(`/v1/companies/${target.companyId}/financial-entries/${id}/reversal`)
    .send({ reason: 'Teste' })
    .expect(200);

const entries = async (target: Owner) =>
  (
    await target.person.http
      .get(`/v1/companies/${target.companyId}/financial-entries?month=2025-01`)
      .expect(200)
  ).body.entries as object[];

const actions = (tenantId: string) =>
  test.database.withTenant(tenantId, async (tx) =>
    (
      await tx.auditEvent.findMany({
        where: { action: { in: [...BANK_ACTIONS] } },
        orderBy: { occurredAt: 'asc' },
      })
    ).map(({ action, subjectId }) => [action, subjectId]),
  );
const BANK_ACTIONS = [
  'BANK_STATEMENT_IMPORTED',
  'BANK_STATEMENT_DELETED',
  'BANK_LINES_RECONCILED',
  'BANK_LINE_IGNORED',
  'BANK_LINE_REOPENED',
] as const;

describe('importação', () => {
  it('guarda as linhas, sem mexer no financeiro, e compara o saldo', async () => {
    const target = await owner();
    await entry(target, '30');
    const { body } = await send(target, [line('-30'), line('50.5', 'Pix recebido')], {
      balance: { amount: '120.50', date: '2025-01-31' },
    }).expect(201);
    expect(body).toEqual({ added: 2, repeated: 0, skipped: 0 });
    expect(await entries(target)).toHaveLength(1);
    expect(await review(target)).toMatchObject({
      statements: [{ startDate: '2025-01-15', endDate: '2025-01-15', lineCount: 2 }],
      pendingCount: 2,
      balance: { date: '2025-01-31', bank: '120.50', recorded: '70.00', difference: '50.50' },
      lines: [
        { amount: '-30.00', status: 'PENDING', record: null },
        { amount: '50.50', description: 'Pix recebido', suggestedId: null, records: [] },
      ],
    });
  });

  it('não repete dias em comum, mas mantém movimentos iguais no mesmo dia', async () => {
    const target = await owner();
    await send(target, [line('-5'), line('-5')]).expect(201);
    const { body } = await send(target, [
      ...[line('-5'), line('-5'), line('-5')],
      ...[line('-5', 'Outro'), line('-5', 'Pix', '2025-01-16')],
    ]).expect(201);
    expect(body).toEqual({ added: 3, repeated: 2, skipped: 0 });
    expect((await review(target)).pendingCount).toBe(5);
    // Em outra conta, é outro movimento.
    const other = await send(target, [line('-5')], { accountId: target.cash }).expect(201);
    expect(other.body.added).toBe(1);
  });

  it('o mesmo pedido não importa de novo, mesmo simultâneo', async () => {
    const target = await owner();
    const id = randomUUID();
    const responses = await Promise.all(
      Array.from({ length: 4 }, () => send(target, [line('-5'), line('-5')], { id })),
    );
    for (const { status, body } of responses) {
      expect(status).toBe(201);
      expect(body).toEqual({ added: 2, repeated: 0, skipped: 0 });
    }
    expect(await review(target)).toMatchObject({ pendingCount: 2, statements: [{ id }] });
    await send(target, [line('-5')], { id, accountId: target.cash }).expect(409);
    expect(await actions(target.tenantId)).toEqual([['BANK_STATEMENT_IMPORTED', id]]);
  });

  it('deixa de fora o que é anterior ao saldo inicial ou ainda não aconteceu', async () => {
    const target = await owner();
    const outside = [
      line('-1', 'Antes', '2025-01-09'),
      line('-1', 'Depois', addDays(todayInBrazil(), 1)),
    ];
    const { body } = await send(target, [...outside, line('-1', 'No dia', '2025-01-10')]);
    expect(body).toEqual({ added: 1, repeated: 0, skipped: 2 });
    const refused = await send(target, outside).expect(400);
    expect(refused.body.message).toContain('saldo inicial da conta Banco, de 10/01/2025');
  });

  it('aceita um mês cheio de movimentos', async () => {
    const target = await owner();
    const lines = Array.from({ length: 2000 }, (_, i) => line('-1.25', `${i} ${'ç'.repeat(120)}`));
    expect((await send(target, lines).expect(201)).body.added).toBe(2000);
    await send(target, [...lines, line('-1')]).expect(400);
  });

  it.each([
    [{ lines: [] }],
    [{ lines: [line('0')] }],
    [{ lines: [line('1.001')] }],
    [{ lines: [line('1', ' ')] }],
    [{ lines: [line('1', 'Pix', '2025-02-30')] }],
    [{ accountId: 'x' }],
    [{ balance: { amount: 'x', date: '2025-01-31' } }],
  ])('recusa %j', async (invalid) => {
    const target = await owner();
    await send(target, [line('1')], invalid).expect(400);
  });

  it('conta arquivada não recebe extrato', async () => {
    const target = await owner();
    await target.person.http
      .patch(`/v1/companies/${target.companyId}/financial-accounts/${target.bank}`)
      .send({ archived: true })
      .expect(200);
    await send(target, [line('1')]).expect(409);
  });

  it('apagar leva as linhas e mantém os registros, e o extrato pode voltar', async () => {
    const target = await owner();
    const id = randomUUID();
    await send(target, [line('-30')], { id }).expect(201);
    const { id: lineId } = await only(target);
    const entryId = randomUUID();
    await answer(target, lineId, 'entry', {
      ...{ id: entryId, categoryId: target.costs, description: 'Posto' },
    }).expect(204);
    await target.person.http.delete(`${url(target)}/${id}`).expect(204);
    await target.person.http.delete(`${url(target)}/${id}`).expect(404);
    expect(await entries(target)).toHaveLength(1);
    expect(await review(target, '&month=2025-01')).toMatchObject({ statements: [], lines: [] });
    await send(target, [line('-30')], { id }).expect(201);
    expect((await only(target)).suggestedId).toBe(entryId);
  });
});

describe('sugestão e confirmação', () => {
  it('sugere o registro de mesmo valor e data próxima, e confirmar não muda o financeiro', async () => {
    const target = await owner();
    const near = await entry(target, '30');
    const far = await entry(target, '30', { paymentDate: '2025-02-20' });
    await entry(target, '30', { accountId: target.cash });
    await reverse(target, await entry(target, '30'));
    await send(target, [line('-30')]).expect(201);
    const pending = await only(target);
    expect(pending.suggestedId).toBe(near);
    expect(pending.records.map(({ id }) => id)).toEqual([near, far]);

    const matches = [{ lineId: pending.id, kind: 'ENTRY', recordId: near }];
    await match(target, matches).expect(204);
    await match(target, matches).expect(204);
    expect(await review(target)).toMatchObject({ pendingCount: 0, lines: [], missing: [] });
    expect((await review(target, '&month=2025-01')).lines).toMatchObject([
      { status: 'MATCHED', record: { id: near, kind: 'ENTRY', amount: '-30.00' }, records: [] },
    ]);
    // A linha já tem resposta.
    await match(target, [{ lineId: pending.id, kind: 'ENTRY', recordId: far }]).expect(409);
    expect((await actions(target.tenantId)).slice(1)).toEqual([
      ['BANK_LINES_RECONCILED', target.bank],
    ]);
  });

  it('confirma transferência nas duas contas e a fatura do cartão em uma linha só', async () => {
    const target = await owner();
    const transferId = await target.create('financial-transfers', {
      ...{ id: randomUUID(), fromAccountId: target.cash, toAccountId: target.bank },
      ...{ amount: '40', transferDate: '2025-01-15' },
    });
    const cardId = await target.create('credit-cards', {
      ...{ name: 'Roxo', closingDay: 1, dueDay: 15 },
    });
    for (const amount of ['10', '15.5']) {
      await target.create('financial-titles', {
        ...{ id: randomUUID(), categoryId: target.costs, amount, cardId },
        ...{ description: 'Compra', competenceDate: '2025-01-11', dueDate: '2025-01-15' },
      });
    }
    const paymentId = await target.create(`credit-cards/${cardId}/invoice-payments`, {
      ...{ id: randomUUID(), dueDate: '2025-01-15', accountId: target.bank },
      ...{ amount: '25.50', paymentDate: '2025-01-15' },
    });
    await send(target, [line('40'), line('-25.5', 'Fatura')]).expect(201);
    await send(target, [line('-40')], { accountId: target.cash }).expect(201);

    const { lines } = await review(target);
    expect(lines).toMatchObject([
      { amount: '-25.50', suggestedId: paymentId, records: [{ kind: 'INVOICE_PAYMENT' }] },
      { amount: '40.00', suggestedId: transferId, records: [{ kind: 'TRANSFER' }] },
    ]);
    const confirm = (pending: Line[]) =>
      match(
        target,
        pending.map(({ id, suggestedId, records }) => ({
          ...{ lineId: id, kind: records[0]!.kind, recordId: suggestedId },
        })),
      );
    await confirm(lines).expect(204);
    const cash = await review(target, '', target.cash);
    expect(cash.lines).toMatchObject([{ amount: '-40.00', suggestedId: transferId }]);
    await confirm(cash.lines).expect(204);
    expect((await review(target, '', target.cash)).pendingCount).toBe(0);
    expect((await review(target)).pendingCount).toBe(0);
  });

  it('duas linhas não ficam com o mesmo registro em pedidos simultâneos', async () => {
    const target = await owner();
    const recordId = await entry(target, '30');
    await send(target, [line('-30'), line('-30')]).expect(201);
    const { lines } = await review(target);
    const responses = await Promise.all(
      lines.map(({ id }) => match(target, [{ lineId: id, kind: 'ENTRY', recordId }])),
    );
    expect(responses.map(({ status }) => status).sort()).toEqual([204, 409]);
    expect((await review(target)).pendingCount).toBe(1);
  });

  it('recusa valor, conta ou registro errado, e nenhuma linha do pedido muda', async () => {
    const target = await owner();
    const right = await entry(target, '30');
    const other = await entry(target, '31');
    const elsewhere = await entry(target, '30', { accountId: target.cash });
    await send(target, [line('-30'), line('-30', 'Outro')]).expect(201);
    const [first, second] = (await review(target)).lines.map(({ id }) => id);
    const good = { lineId: first, kind: 'ENTRY', recordId: right };
    for (const [bad, status] of [
      [{ lineId: second, kind: 'ENTRY', recordId: other }, 409],
      [{ lineId: second, kind: 'ENTRY', recordId: elsewhere }, 404],
      [{ lineId: second, kind: 'TRANSFER', recordId: other }, 404],
      [{ lineId: second, kind: 'ENTRY', recordId: right }, 409],
      [{ lineId: randomUUID(), kind: 'ENTRY', recordId: right }, 404],
      [{ lineId: first, kind: 'ENTRY', recordId: right }, 400],
    ] as const) {
      await match(target, [good, bad]).expect(status);
      expect((await review(target)).pendingCount).toBe(2);
    }
    await match(target, [good]).expect(204);
    // O registro já é da outra linha, e por isso também não é mais sugerido.
    await match(target, [{ ...good, lineId: second }]).expect(409);
    expect(await only(target)).toMatchObject({ suggestedId: null, records: [] });
  });

  it('estornar o registro ou trocar a conta dele devolve a linha', async () => {
    const target = await owner();
    const entryId = await entry(target, '30');
    await send(target, [line('-30')]).expect(201);
    const { id } = await only(target);
    const confirm = () => match(target, [{ lineId: id, kind: 'ENTRY', recordId: entryId }]);
    await confirm().expect(204);
    const move = (accountId: string) =>
      target.person.http
        .patch(`/v1/companies/${target.companyId}/financial-entries/${entryId}`)
        .send({ accountId, categoryId: target.costs, contactId: null })
        .expect(200);
    await move(target.cash);
    expect(await review(target)).toMatchObject({ pendingCount: 1, lines: [{ record: null }] });
    await move(target.bank);
    expect((await review(target)).pendingCount).toBe(0);
    await reverse(target, entryId);
    expect((await review(target)).pendingCount).toBe(1);
    await confirm().expect(404);
    const again = await entry(target, '30');
    await match(target, [{ lineId: id, kind: 'ENTRY', recordId: again }]).expect(204);
  });
});

describe('o que só está no banco', () => {
  it('registra a despesa e a receita com o valor e a data do banco', async () => {
    const target = await owner();
    await send(target, [line('-12.34', 'Tarifa'), line('56.78', 'Pix')]).expect(201);
    const [expense, income] = (await review(target)).lines;
    const wrong = { id: randomUUID(), categoryId: target.sales, description: 'Tarifa' };
    const refused = await answer(target, expense!.id, 'entry', wrong).expect(400);
    expect(refused.body.message).toContain('categoria de despesa');

    const right = { ...wrong, categoryId: target.costs };
    const twice = await Promise.all([1, 2].map(() => answer(target, expense!.id, 'entry', right)));
    expect(twice.map(({ status }) => status)).toEqual([204, 204]);
    await answer(target, expense!.id, 'entry', { ...right, id: randomUUID() }).expect(409);
    await answer(target, income!.id, 'entry', {
      ...{ id: randomUUID(), categoryId: target.sales, description: 'Corrida' },
    }).expect(204);
    expect(await entries(target)).toHaveLength(2);
    expect(await entries(target)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ...{ kind: 'EXPENSE', amount: '12.34', description: 'Tarifa' },
          ...{ paymentDate: '2025-01-15', competenceDate: '2025-01-15' },
        }),
        expect.objectContaining({ kind: 'INCOME', amount: '56.78' }),
      ]),
    );
    expect((await review(target)).pendingCount).toBe(0);
  });

  it('registra a transferência no sentido certo', async () => {
    const target = await owner();
    await send(target, [line('-20'), line('50')]).expect(201);
    const [out, back] = (await review(target)).lines;
    await answer(target, out!.id, 'transfer', {
      ...{ id: randomUUID(), otherAccountId: target.bank },
    }).expect(400);
    for (const { id } of [out!, back!]) {
      await answer(target, id, 'transfer', {
        ...{ id: randomUUID(), otherAccountId: target.cash },
      }).expect(204);
    }
    expect((await review(target, '&month=2025-01')).lines).toMatchObject([
      { amount: '-20.00', record: { description: 'De Banco para Caixa' } },
      { amount: '50.00', record: { description: 'De Caixa para Banco' } },
    ]);
  });

  it('marca como paga a conta em aberto de mesmo valor', async () => {
    const target = await owner();
    const title = (amount: string, change: object = {}) =>
      target.create('financial-titles', {
        ...{ id: randomUUID(), categoryId: target.costs, amount, description: 'DAS' },
        ...{ competenceDate: '2025-01-11', dueDate: '2025-01-20', ...change },
      });
    const titleId = await title('80.90');
    await title('80.90', { categoryId: target.sales });
    await title('80.91');
    await send(target, [line('-80.9'), line('-80.9', 'Outro')]).expect(201);
    const [first, second] = (await review(target)).lines;
    expect(first!.titles).toMatchObject([{ id: titleId, description: 'DAS', date: '2025-01-20' }]);
    const body = { id: randomUUID(), titleId };
    await answer(target, first!.id, 'settlement', body).expect(204);
    await answer(target, first!.id, 'settlement', body).expect(204);
    await answer(target, second!.id, 'settlement', { id: randomUUID(), titleId }).expect(409);
    const month = await target.person.http
      .get(`/v1/companies/${target.companyId}/financial-titles?month=2025-01`)
      .expect(200);
    const titles = month.body.titles as { id: string }[];
    expect(titles.find(({ id }) => id === titleId)).toMatchObject({
      status: 'SETTLED',
      settlements: [{ id: body.id, amount: '80.90', paymentDate: '2025-01-15' }],
    });
    expect((await only(target)).titles).toEqual([]);
  });

  it('um valor que entrou não paga uma conta a pagar', async () => {
    const target = await owner();
    const titleId = await target.create('financial-titles', {
      ...{ id: randomUUID(), categoryId: target.costs, amount: '10', description: 'Luz' },
      ...{ competenceDate: '2025-01-11', dueDate: '2025-01-20' },
    });
    await send(target, [line('10')]).expect(201);
    const { id, titles } = await only(target);
    expect(titles).toEqual([]);
    await answer(target, id, 'settlement', { id: randomUUID(), titleId }).expect(400);
    expect(await entries(target)).toEqual([]);
  });

  it('ignora e devolve a linha', async () => {
    const target = await owner();
    await send(target, [line('-1')]).expect(201);
    const { id } = await only(target);
    const ignore = () => target.person.http.put(`${url(target)}/lines/${id}/ignored`);
    await ignore().expect(204);
    await ignore().expect(204);
    expect((await review(target)).pendingCount).toBe(0);
    await answer(target, id, 'entry', {
      ...{ id: randomUUID(), categoryId: target.costs, description: 'Tarifa' },
    }).expect(409);
    await answer(target, id, 'reopening', {}).expect(204);
    await answer(target, id, 'reopening', {}).expect(204);
    expect((await review(target)).pendingCount).toBe(1);
    expect((await actions(target.tenantId)).slice(1)).toEqual([
      ['BANK_LINE_IGNORED', id],
      ['BANK_LINE_REOPENED', id],
    ]);
  });

  it('mostra o que está registrado nos dias do extrato e não apareceu nele', async () => {
    const target = await owner();
    const missing = await entry(target, '99', { paymentDate: '2025-01-14' });
    await entry(target, '98', { paymentDate: '2025-01-21' });
    await send(target, [
      line('-1', 'Primeiro', '2025-01-12'),
      line('-1', 'Último', '2025-01-20'),
    ]).expect(201);
    expect((await review(target)).missing.map(({ id }) => id)).toEqual([missing]);
  });

  it('sem a auditoria, nada é gravado', async () => {
    const target = await owner();
    await send(target, [line('-1')]).expect(201);
    const { id } = await only(target);
    const spy = vi.spyOn(test.app.get(AuditService), 'record').mockRejectedValue(new Error('x'));
    try {
      await answer(target, id, 'entry', {
        ...{ id: randomUUID(), categoryId: target.costs, description: 'Tarifa' },
      }).expect(500);
      await send(target, [line('-2')]).expect(500);
    } finally {
      spy.mockRestore();
    }
    expect(await entries(target)).toEqual([]);
    expect((await review(target)).pendingCount).toBe(1);
  });
});
