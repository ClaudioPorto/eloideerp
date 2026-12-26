import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

/** Uma entrada, um valor a pagar e um pagamento dele. */
async function owner() {
  const person = await new Person(test).join();
  const { companyId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async (path: string, body: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(body).expect(status)).body as { id: string };
  const { id: accountId } = await post('financial-accounts', {
    name: 'Banco',
    kind: 'CHECKING',
    openingBalance: '500',
    openingDate: '2025-01-01',
  });
  const { id: sales } = await post('financial-categories', { name: 'Vendas', kind: 'INCOME' });
  const { id: rent } = await post('financial-categories', { name: 'Ocupação', kind: 'EXPENSE' });
  const { id: contactId } = await post('contacts', { name: 'João Fictício' });
  const entry = await post('financial-entries', {
    id: randomUUID(),
    accountId,
    categoryId: sales,
    contactId,
    amount: '1250.00',
    description: 'Pão de açúcar 100%',
    competenceDate: '2025-01-10',
    paymentDate: '2025-01-10',
  });
  const title = await post('financial-titles', {
    id: randomUUID(),
    categoryId: rent,
    amount: '80.00',
    description: 'Aluguel da loja',
    competenceDate: '2025-02-01',
    dueDate: '2025-02-10',
  });
  await post(`financial-titles/${title.id}/settlements`, {
    id: randomUUID(),
    accountId,
    amount: '80.00',
    paymentDate: '2025-02-10',
  });
  const request = (text: string) => person.http.get(`${base}/financial-search`).query({ text });
  return {
    companyId,
    entry,
    title,
    post,
    request,
    find: async (text: string) => {
      const { body } = await request(text).expect(200);
      return (body as { id: string }[]).map(({ id }) => id);
    },
  };
}

it('acha pela descrição, pessoa, categoria e valor, sem acento e em qualquer ordem', async () => {
  const { entry, title, request, find } = await owner();
  const { body } = await request('joao ACUCAR').expect(200);
  expect(body).toEqual([
    {
      id: entry.id,
      type: 'ENTRY',
      kind: 'INCOME',
      description: 'Pão de açúcar 100%',
      amount: '1250.00',
      date: '2025-01-10',
      contact: 'João Fictício',
      cancelled: false,
    },
  ]);
  expect(await find('1.250,00')).toEqual([entry.id]);
  expect(await find('100%')).toEqual([entry.id]);
  expect(await find('ocupacao')).toEqual([title.id]);
  // O pagamento tem a mesma descrição e não aparece de novo.
  expect(await find('aluguel')).toEqual([title.id]);
  expect(await find('aluguel joão')).toEqual([]);
  expect(await find("%_' OR 1=1")).toEqual([]);
});

it('marca o que foi estornado ou cancelado', async () => {
  const { entry, post, request } = await owner();
  await post(`financial-entries/${entry.id}/reversal`, { reason: 'Engano' }, 200);
  const { body } = await request('acucar').expect(200);
  expect(body).toMatchObject([{ id: entry.id, cancelled: true }]);
});

it('exige ao menos duas letras', async () => {
  const { request } = await owner();
  await request('a').expect(400);
  await request('   ').expect(400);
});

it('não acha o que é de outra empresa', async () => {
  const mine = await owner();
  const other = await owner();
  expect(await mine.find('aluguel')).toEqual([mine.title.id]);
  expect(await other.find('aluguel')).toEqual([other.title.id]);
});
