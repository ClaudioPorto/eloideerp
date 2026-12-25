import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Amounts {
  commerce: string;
  industry: string;
  service: string;
  total: string;
  pending: string;
}

interface GrossRevenue extends Amounts {
  meiLimit: { amount: string; months: number; status: string } | null;
  months: (Amounts & { month: string })[];
  categories: { id: string; name: string; activity: string | null; amount: string }[];
}

const NOTHING: Amounts = {
  commerce: '0.00',
  industry: '0.00',
  service: '0.00',
  total: '0.00',
  pending: '0.00',
};

async function owner() {
  const person = await new Person(test).join();
  const { companyId, tenantId } = await person.registerCompany();
  const base = `/v1/companies/${companyId}`;
  const post = async (path: string, body: object, status = 201) =>
    (await person.http.post(`${base}/${path}`).send(body).expect(status)).body as { id: string };
  const { id: accountId } = await post('financial-accounts', {
    name: 'Banco',
    kind: 'CHECKING',
    openingBalance: '500',
    openingDate: '2024-01-01',
  });
  const record = { amount: '0', description: 'Movimento fictício' };
  return {
    person,
    companyId,
    tenantId,
    accountId,
    base,
    category: async (name: string, kind = 'INCOME') =>
      (await post('financial-categories', { name, kind })).id,
    /** Tudo é pago em 2026, para mostrar que a data do pagamento não conta. */
    entry: async (categoryId: string, amount: string, competenceDate: string) => {
      const id = randomUUID();
      const dates = { competenceDate, paymentDate: '2026-02-10' };
      await post('financial-entries', { ...record, ...dates, id, accountId, categoryId, amount });
      return id;
    },
    title: async (categoryId: string, amount: string, competenceDate: string) => {
      const id = randomUUID();
      const dates = { competenceDate, dueDate: '2026-02-10' };
      await post('financial-titles', { ...record, ...dates, id, categoryId, amount });
      return id;
    },
    settle: (titleId: string, amount: string) =>
      post(`financial-titles/${titleId}/settlements`, {
        id: randomUUID(),
        accountId,
        amount,
        paymentDate: '2026-02-10',
      }),
    undo: (path: string) => post(path, { reason: 'Valor errado' }, 200),
    classify: (categoryId: string, activity: string, fromYear = 2025) =>
      person.http
        .put(`${base}/gross-revenue/categories/${categoryId}`)
        .send({ fromYear, activity }),
    revenue: async (year = 2025) =>
      (await person.http.get(`${base}/gross-revenue`).query({ year }).expect(200))
        .body as GrossRevenue,
  };
}

const classifications = (tenantId: string) =>
  test.database.withTenant(tenantId, (tx) =>
    tx.auditEvent.count({ where: { action: 'REVENUE_CATEGORY_CLASSIFIED' } }),
  );

it('separa por atividade e mês, pela data da venda, do primeiro ao último dia do ano', async () => {
  const { category, entry, classify, revenue } = await owner();
  const goods = await category('Mercadorias');
  const crafts = await category('Peças próprias');
  const services = await category('Consertos');
  const loan = await category('Empréstimo');
  const rent = await category('Aluguel', 'EXPENSE');
  await classify(goods, 'COMMERCE').expect(204);
  await classify(crafts, 'INDUSTRY').expect(204);
  await classify(services, 'SERVICE').expect(204);
  await classify(loan, 'NOT_GROSS_REVENUE').expect(204);
  await entry(goods, '1000', '2024-12-31');
  await entry(goods, '0.10', '2025-01-01');
  await entry(goods, '0.20', '2025-01-31');
  await entry(crafts, '40', '2025-01-15');
  await entry(services, '50.50', '2025-12-31');
  await entry(services, '2000', '2026-01-01');
  await entry(loan, '5000', '2025-01-10');
  await entry(rent, '80', '2025-01-10');

  const { months, categories, meiLimit: limit, ...year } = await revenue();
  expect(year).toEqual({
    commerce: '0.30',
    industry: '40.00',
    service: '50.50',
    total: '90.80',
    pending: '0.00',
    goods: '40.30',
  });
  expect(limit?.status).toBe('WITHIN');
  expect(months).toHaveLength(12);
  expect(months[0]).toEqual({
    ...NOTHING,
    month: '2025-01',
    commerce: '0.30',
    industry: '40.00',
    total: '40.30',
  });
  expect(months[1]).toEqual({ ...NOTHING, month: '2025-02' });
  expect(months[11]).toEqual({ ...NOTHING, month: '2025-12', service: '50.50', total: '50.50' });
  expect(categories.map(({ name, amount }) => [name, amount])).toEqual([
    ['Consertos', '50.50'],
    ['Empréstimo', '5000.00'],
    ['Mercadorias', '0.30'],
    ['Peças próprias', '40.00'],
  ]);
});

it('o desconto no pagamento não reduz, e os juros recebidos só contam a partir de 2027', async () => {
  const { person, companyId, tenantId, accountId, category, title, classify, revenue } =
    await owner();
  const goods = await category('Mercadorias');
  await classify(goods, 'COMMERCE').expect(204);
  const titleId = await title(goods, '1000', '2025-12-20');
  const createdBy = await person.userId();
  // Direto no banco, porque a API não aceita pagamento em data futura.
  const pay = (paymentDate: string) =>
    test.database.withTenant(tenantId, (tx) =>
      tx.financialEntry.create({
        data: {
          id: randomUUID(),
          tenantId,
          companyId,
          accountId,
          categoryId: goods,
          titleId,
          kind: 'INCOME',
          amount: '110',
          lateFee: '10',
          discount: '30',
          description: 'Baixa fictícia',
          competenceDate: new Date('2025-12-20'),
          paymentDate: new Date(paymentDate),
          createdBy,
        },
      }),
    );
  await pay('2026-12-31');
  await pay('2027-01-01');
  expect((await revenue(2025)).total).toBe('1000.00');
  expect((await revenue(2026)).total).toBe('0.00');
  const later = await revenue(2027);
  expect(later).toMatchObject({ commerce: '10.00', total: '10.00' });
  expect(later.months[0]).toMatchObject({ month: '2027-01', total: '10.00' });
});

it('a venda a prazo conta uma vez, inteira, e o que foi anulado sai do mês original', async () => {
  const { category, entry, title, settle, undo, classify, revenue } = await owner();
  const sales = await category('Vendas');
  await classify(sales, 'COMMERCE').expect(204);
  await settle(await title(sales, '100.10', '2025-03-05'), '40');
  expect(await revenue()).toMatchObject({ total: '100.10' });
  // O recebimento em 2026 não é receita de 2026.
  expect(await revenue(2026)).toMatchObject(NOTHING);
  await undo(`financial-entries/${await entry(sales, '7', '2025-03-05')}/reversal`);
  await undo(`financial-titles/${await title(sales, '9', '2025-03-05')}/cancellation`);
  const { total, months } = await revenue();
  expect([total, months[2]?.total]).toEqual(['100.10', '100.10']);
});

it('mostra como pendente a receita sem classificação, sem somar no total', async () => {
  const { category, entry, revenue } = await owner();
  const sales = await category('Vendas');
  await entry(sales, '30', '2025-05-05');
  const result = await revenue();
  expect(result).toMatchObject({ ...NOTHING, pending: '30.00' });
  expect(result.months[4]).toMatchObject({ total: '0.00', pending: '30.00' });
  expect(result.categories).toMatchObject([{ id: sales, activity: null, amount: '30.00' }]);
});

it('classificação nova vale do ano informado em diante e não muda os anteriores', async () => {
  const { category, entry, classify, revenue } = await owner();
  const interest = await category('Juros por atraso');
  for (const year of [2024, 2025, 2026, 2027]) await entry(interest, '10', `${year}-06-01`);
  await classify(interest, 'COMMERCE', 2026).expect(204);
  await classify(interest, 'NOT_GROSS_REVENUE', 2025).expect(204);
  expect(await revenue(2024)).toMatchObject({ total: '0.00', pending: '10.00' });
  expect(await revenue(2025)).toMatchObject({ total: '0.00', pending: '0.00' });
  expect(await revenue(2026)).toMatchObject({ commerce: '10.00', pending: '0.00' });
  expect(await revenue(2027)).toMatchObject({ commerce: '10.00', pending: '0.00' });
  // Corrigir um ano troca a classificação dele.
  await classify(interest, 'SERVICE', 2026).expect(204);
  expect(await revenue(2027)).toMatchObject({ commerce: '0.00', service: '10.00' });
});

it('audita cada mudança, mas não o pedido repetido', async () => {
  const { tenantId, category, classify } = await owner();
  const sales = await category('Vendas');
  await classify(sales, 'COMMERCE').expect(204);
  await classify(sales, 'COMMERCE').expect(204);
  expect(await classifications(tenantId)).toBe(1);
  await classify(sales, 'SERVICE').expect(204);
  expect(await classifications(tenantId)).toBe(2);
});

it('categoria arquivada aparece só no ano em que teve receita', async () => {
  const { base, person, category, entry, classify, revenue } = await owner();
  const sales = await category('Vendas');
  await classify(sales, 'COMMERCE').expect(204);
  await entry(sales, '10', '2025-01-10');
  await person.http
    .patch(`${base}/financial-categories/${sales}`)
    .send({ archived: true })
    .expect(200);
  expect(await revenue()).toMatchObject({ total: '10.00', categories: [{ id: sales }] });
  expect(await revenue(2026)).toMatchObject({ categories: [] });
});

it('recusa despesa, dados inválidos e quem não tem permissão', async () => {
  const { base, tenantId, category, classify, person } = await owner();
  const sales = await category('Vendas');
  const rent = await category('Aluguel', 'EXPENSE');
  await classify(rent, 'COMMERCE').expect(404);
  await classify(sales, 'OTHER').expect(400);
  await classify(sales, 'COMMERCE', 1999).expect(400);
  await classify(sales, 'COMMERCE', 2025.5).expect(400);
  await person.http.get(`${base}/gross-revenue`).expect(400);
  await person.http.get(`${base}/gross-revenue`).query({ year: '26' }).expect(400);
  expect(await classifications(tenantId)).toBe(0);

  const member = await new Person(test).join();
  await member.ownTenant('MEMBER', tenantId);
  await member.http.get(`${base}/gross-revenue`).query({ year: 2025 }).expect(403);
  await member.http
    .put(`${base}/gross-revenue/categories/${sales}`)
    .send({ fromYear: 2025, activity: 'COMMERCE' })
    .expect(403);
});

it('o banco recusa classificar despesa e apagar classificação', async () => {
  const { tenantId, companyId, category, classify } = await owner();
  const rent = await category('Aluguel', 'EXPENSE');
  await classify(await category('Vendas'), 'COMMERCE').expect(204);
  await expect(
    test.database.withTenant(tenantId, (tx) =>
      tx.revenueClassification.create({
        data: { tenantId, companyId, categoryId: rent, fromYear: 2025, activity: 'COMMERCE' },
      }),
    ),
  ).rejects.toMatchObject({ code: 'P2003' });
  await expect(
    test.database.withTenant(tenantId, (tx) =>
      tx.$executeRawUnsafe('DELETE FROM revenue_classification'),
    ),
  ).rejects.toThrow(/permission/);
});

it('usa o limite do MEI que vale em cada ano, sem mudar os anteriores', async () => {
  // A empresa de teste abriu em 15/03/2024: dez meses de R$ 6.750,00.
  const { revenue } = await owner();
  const limits = await Promise.all([2023, 2024, 2025, 2026, 2027, 2028, 2030].map(revenue));
  expect(limits.map(({ meiLimit }) => meiLimit && [meiLimit.amount, meiLimit.months])).toEqual([
    null,
    ['67500.00', 10],
    ['81000.00', 12],
    ['81000.00', 12],
    ['110000.00', 12],
    ['140000.00', 12],
    ['140000.00', 12],
  ]);
});

it('compara o limite só com a receita bruta, e não com o que falta classificar', async () => {
  const { category, title, classify, revenue } = await owner();
  const sales = await category('Vendas');
  await title(sales, '81000.01', '2025-06-10');
  expect((await revenue()).meiLimit).toMatchObject({ status: 'WITHIN', usedPercent: '0.0' });
  await classify(sales, 'COMMERCE').expect(204);
  expect((await revenue()).meiLimit).toMatchObject({
    status: 'EXCEEDED',
    usedPercent: '100.0',
    remaining: '-0.01',
    tolerancePercent: 20,
  });
  await title(sales, '16200', '2025-07-10');
  expect((await revenue()).meiLimit).toMatchObject({ status: 'EXCEEDED_TOLERANCE' });
});

it('sem limite do MEI no ano em que a empresa deixou de ser MEI, e com ele no anterior', async () => {
  const { base, person, revenue } = await owner();
  const change = (validFrom: string) =>
    person.http.post(`${base}/profiles`).send({
      validFrom,
      legalNature: '213-5',
      framework: 'ME',
      size: 'ME',
      taxRegime: 'SIMPLES_NACIONAL',
    });
  await change('2026-01-01').expect(201);
  expect((await revenue(2025)).meiLimit).toMatchObject({ amount: '81000.00' });
  expect((await revenue(2026)).meiLimit).toBeNull();
});
