import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  dayInMonth,
  dueDateAfter,
  invoiceDueDate,
} from '../src/modules/financial/titles/installments.ts';
import { AuditService } from '../src/modules/platform/index.ts';
import { fromDbDate, toDbDate, todayInBrazil } from '../src/shared/time/civil-date.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Item {
  id: string;
  name: string;
}
interface Recurring {
  id: string;
  amount: string;
  startDate: string;
  nextDate: string;
  ended: boolean;
}
interface Title {
  id: string;
  status: string;
  amount: string;
  description: string;
  competenceDate: string;
  dueDate: string;
  recurringTitleId: string | null;
  cancellation: { reason: string } | null;
}

const today = todayInBrazil();
/** Dia a `days` de hoje. */
const day = (days: number) => {
  const date = toDbDate(today);
  date.setUTCDate(date.getUTCDate() + days);
  return fromDbDate(date);
};
/** Datas esperadas: do começo até 30 dias à frente, uma por mês. */
const datesFrom = (start: string) =>
  Array.from({ length: 15 }, (_, months) => dueDateAfter(start, months)).filter(
    (date) => date <= day(30),
  );

async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async <T = Item>(path: string, body: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(body).expect(status)).body as T;
  const get = async <T>(path: string) =>
    (await person.http.get(`${base}/${path}`).expect(200)).body as T;
  const rent = await post('financial-categories', { name: 'Aluguel', kind: 'EXPENSE' });
  const sales = await post('financial-categories', { name: 'Mensalidades', kind: 'INCOME' });
  const recurring = (change: object = {}) => ({
    id: randomUUID() as string,
    categoryId: rent.id,
    amount: '850',
    description: 'Aluguel da loja',
    startDate: today,
    contactId: null,
    cardId: null,
    ...change,
  });
  return {
    person,
    tenantId,
    companyId,
    base,
    post,
    get,
    rent,
    sales,
    recurring,
    create: (change: object = {}, status?: number) =>
      post<Recurring>('recurring-titles', recurring(change), status),
    patch: (id: string, amount: string) =>
      person.http.patch(`${base}/recurring-titles/${id}`).send({ amount }),
    end: (id: string, status = 200) => post<Recurring>(`recurring-titles/${id}/end`, {}, status),
    titles: async (query = '') =>
      (await get<{ titles: Title[] }>(`financial-titles${query}`)).titles,
    account: () =>
      post('financial-accounts', {
        name: 'Banco',
        kind: 'CHECKING',
        openingBalance: '5000',
        openingDate: '2025-01-01',
      }),
    actions: () =>
      test.database.withTenant(tenantId, async (tx) =>
        (await tx.auditEvent.findMany({ orderBy: { occurredAt: 'asc' } }))
          .map(({ action }) => action)
          .filter((action) => /RECURRING|TITLE_CHANGED/.test(action)),
      ),
  };
}
type Owner = Awaited<ReturnType<typeof owner>>;

/** Conta fixa como fica depois de meses sem ninguém abrir o sistema. */
const forgotten = async ({ person, tenantId, companyId, rent }: Owner, startDate: string) => {
  const createdBy = await person.userId();
  const id = randomUUID();
  await test.database.withTenant(tenantId, (tx) =>
    tx.recurringTitle.create({
      data: {
        ...{ tenantId, id, companyId, createdBy, categoryId: rent.id, kind: 'EXPENSE' },
        ...{ amount: '850', description: 'Aluguel da loja' },
        ...{ startDate: toDbDate(startDate), nextDate: toDbDate(startDate) },
      },
    }),
  );
  return id;
};

describe('conta fixa', () => {
  it('cria um título por mês, desde a primeira data até 30 dias à frente', async () => {
    const target = await owner();
    const start = dueDateAfter(today, -3);
    const item = await target.create({ startDate: start });
    const dates = datesFrom(start);
    expect(dates.length).toBeGreaterThanOrEqual(4);
    expect(item).toMatchObject({ amount: '850.00', nextDate: dueDateAfter(start, dates.length) });
    const titles = await target.titles();
    expect(titles.map(({ dueDate }) => dueDate)).toEqual(dates);
    expect(titles.map(({ competenceDate }) => competenceDate)).toEqual(dates);
    expect(titles[0]).toMatchObject({ amount: '850.00', recurringTitleId: item.id });
    expect(await target.get('recurring-titles')).toEqual([item]);
  });

  it('no dia 31, usa o último dia dos meses mais curtos sem perder o 31', async () => {
    const target = await owner();
    const start = Array.from({ length: 11 }, (_, months) =>
      dayInMonth(today.slice(0, 7), 31, months - 11),
    ).find((date) => date.endsWith('-31'))!;
    await target.create({ startDate: start });
    expect((await target.titles()).map(({ dueDate }) => dueDate)).toEqual(datesFrom(start));
  });

  it('depois de meses sem uso, cria os que faltam uma única vez, mesmo com leituras juntas', async () => {
    const target = await owner();
    const start = dueDateAfter(today, -5);
    const id = await forgotten(target, start);
    const month = today.slice(0, 7);
    await Promise.all([
      target.titles(),
      target.titles(),
      target.get(`financial-result?month=${month}`),
      target.get('recurring-titles'),
    ]);
    const titles = await target.titles();
    expect(titles.map(({ dueDate }) => dueDate)).toEqual(datesFrom(start));
    expect(new Set(titles.map(({ recurringTitleId }) => recurringTitleId))).toEqual(new Set([id]));
  });

  it('entra no resultado e na receita bruta mesmo se ninguém abriu os títulos', async () => {
    const target = await owner();
    await forgotten(target, today);
    const result = await target.get<{ expense: string }>(
      `financial-result?month=${today.slice(0, 7)}`,
    );
    expect(Number(result.expense)).toBeGreaterThanOrEqual(850);
  });

  it('no cartão, cada compra entra na fatura do fechamento', async () => {
    const target = await owner();
    const days = { closingDay: 25, dueDay: 5 };
    const card = await target.post('credit-cards', { name: 'Cartão azul', ...days });
    const start = dueDateAfter(today, -2);
    await target.create({ cardId: card.id, startDate: start });
    const titles = await target.titles();
    expect(titles.map(({ competenceDate }) => competenceDate)).toEqual(datesFrom(start));
    expect(titles.map(({ dueDate }) => dueDate)).toEqual(
      datesFrom(start).map((date) => invoiceDueDate(date, days)),
    );
  });

  it('aceita valor a receber e não volta a criar o mês cancelado', async () => {
    const target = await owner();
    await target.create({ categoryId: target.sales.id, startDate: today });
    const [first, ...others] = await target.titles();
    await target.post(`financial-titles/${first!.id}/cancellation`, { reason: 'Férias' }, 200);
    expect((await target.titles()).map(({ id }) => id)).toEqual(others.map(({ id }) => id));
  });

  it('repetir o pedido não cria outra, nem ao mesmo tempo', async () => {
    const target = await owner();
    const data = target.recurring({ startDate: today });
    const [first, second] = await Promise.all([
      target.post('recurring-titles', data),
      target.post('recurring-titles', data),
    ]);
    expect(second).toEqual(first);
    expect(await target.titles()).toHaveLength(datesFrom(today).length);
    await target.post('recurring-titles', { ...data, amount: '1' }, 409);
  });

  it('o valor novo vale só para os próximos meses', async () => {
    const target = await owner();
    const { id, nextDate } = await target.create();
    const before = await target.titles();
    const { body } = await target.patch(id, '900.50').expect(200);
    expect(body).toMatchObject({ amount: '900.50', nextDate });
    await target.patch(id, '900.50').expect(200);
    expect(await target.titles()).toEqual(before);
    await target.patch(id, '0').expect(400);
    expect(await target.actions()).toEqual(['RECURRING_TITLE_CREATED', 'RECURRING_TITLE_CHANGED']);
  });

  it('encerrada, cancela o que tem data depois de hoje e mantém o que já venceu', async () => {
    const target = await owner();
    // Vence amanhã; por isso, há sempre um título futuro.
    const start = dueDateAfter(day(1), -12);
    const { id } = await target.create({ startDate: start });
    expect(await target.end(id)).toMatchObject({ ended: true });
    expect(await target.end(id)).toMatchObject({ ended: true });
    const open = await target.titles();
    expect(open.map(({ dueDate }) => dueDate)).toEqual(
      datesFrom(start).filter((date) => date <= today),
    );
    const tomorrow = (await target.titles(`?month=${day(1).slice(0, 7)}`)).filter(
      ({ dueDate }) => dueDate === day(1),
    );
    expect(tomorrow).toMatchObject([
      { status: 'CANCELLED', cancellation: { reason: 'Conta fixa encerrada' } },
    ]);
    expect(await target.get('recurring-titles')).toEqual([]);
    await target.patch(id, '1').expect(409);
    expect(await target.actions()).toEqual(['RECURRING_TITLE_CREATED', 'RECURRING_TITLE_ENDED']);
  });

  it('recusa dados inválidos, cadastros arquivados e os de outro cliente', async () => {
    const [target, stranger] = [await owner(), await owner()];
    const card = await target.post('credit-cards', { name: 'Azul', closingDay: 1, dueDay: 8 });
    await target.create({ startDate: dueDateAfter(day(-1), -12) }, 400);
    await target.create({ startDate: '2025-02-30' }, 400);
    await target.create({ amount: '-1' }, 400);
    await target.create({ description: ' ' }, 400);
    await target.create({ cardId: card.id, categoryId: target.sales.id }, 400);
    await target.create({ categoryId: stranger.rent.id }, 404);
    await stranger.create({ cardId: card.id }, 404);
    await target.person.http
      .patch(`${target.base}/credit-cards/${card.id}`)
      .send({ archived: true })
      .expect(200);
    await target.create({ cardId: card.id }, 409);
    expect(await target.titles()).toEqual([]);
  });

  it('sem o registro de auditoria, nada é gravado', async () => {
    const target = await owner();
    const audit = test.app.get(AuditService, { strict: false });
    const record = vi.spyOn(audit, 'record').mockRejectedValue(new Error('falha simulada'));
    await target.create({}, 500);
    record.mockRestore();
    expect(await target.get('recurring-titles')).toEqual([]);
    expect(await target.titles()).toEqual([]);
  });
});

describe('valor diferente em um mês', () => {
  const change = (target: Owner, id: string, body: object, status?: number) =>
    target.post<Title>(`financial-titles/${id}/amount-change`, body, status);

  it('troca o título por outro igual, com o valor certo, e guarda o original cancelado', async () => {
    const target = await owner();
    await target.create({ startDate: today });
    const original = (await target.titles())[0]!;
    const data = { id: randomUUID(), amount: '912.34' };
    const changed = await change(target, original.id, data);
    expect(changed).toEqual({
      ...original,
      id: data.id,
      amount: '912.34',
      openAmount: '912.34',
    });
    // O mesmo pedido, repetido, não troca de novo.
    expect(await change(target, original.id, data)).toEqual(changed);
    await change(target, original.id, { ...data, amount: '1' }, 409);
    await change(target, original.id, { id: randomUUID(), amount: '1' }, 409);
    const all = await target.titles(`?month=${today.slice(0, 7)}`);
    expect(all.find(({ id }) => id === original.id)).toMatchObject({
      status: 'CANCELLED',
      amount: '850.00',
      cancellation: { reason: 'Valor alterado' },
    });
    // O valor igual ao atual não muda nada.
    expect(await change(target, changed.id, { id: randomUUID(), amount: '912.34' })).toMatchObject({
      id: changed.id,
    });
    expect(await target.actions()).toEqual(['RECURRING_TITLE_CREATED', 'FINANCIAL_TITLE_CHANGED']);
  });

  it('recusa título com pagamento até o estorno', async () => {
    const target = await owner();
    const account = await target.account();
    await target.create({ startDate: today });
    const [title] = await target.titles();
    const payment = { id: randomUUID(), accountId: account.id, amount: '100', paymentDate: today };
    await target.post(`financial-titles/${title!.id}/settlements`, payment);
    await change(target, title!.id, { id: randomUUID(), amount: '900' }, 409);
    await target.post(`financial-entries/${payment.id}/reversal`, { reason: 'Engano' }, 200);
    await change(target, title!.id, { id: randomUUID(), amount: '900' });
    await change(target, title!.id, { id: 'x', amount: '900' }, 400);
  });

  it('dois pedidos diferentes ao mesmo tempo deixam um só no lugar', async () => {
    const target = await owner();
    await target.create({ startDate: today });
    const before = await target.titles();
    const results = await Promise.all(
      ['900', '901'].map((amount) =>
        target.person.http
          .post(`${target.base}/financial-titles/${before[0]!.id}/amount-change`)
          .send({ id: randomUUID(), amount }),
      ),
    );
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await target.titles()).toHaveLength(before.length);
  });
});
