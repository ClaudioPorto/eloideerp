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

const ACCOUNT = {
  name: 'Banco Fictício',
  kind: 'CHECKING',
  openingBalance: '1234.5',
  openingDate: '2025-01-31',
};
const CATEGORY = { name: 'Vendas', kind: 'INCOME' };

async function owner() {
  const person = await new Person(test).join();
  return { person, ...(await person.registerCompany()) };
}
type Owner = Awaited<ReturnType<typeof owner>>;

const url = (companyId: string, resource: string) => `/v1/companies/${companyId}/${resource}`;

const actions = async (tenantId: string) =>
  (
    await test.database.withTenant(tenantId, (tx) =>
      tx.auditEvent.findMany({ orderBy: { occurredAt: 'asc' } }),
    )
  ).map((event) => event.action);

/** Contas e categorias seguem as mesmas regras de nome, arquivamento, acesso e auditoria. */
describe.each([
  ['financial-accounts', ACCOUNT, 'FINANCIAL_ACCOUNT'],
  ['financial-categories', CATEGORY, 'FINANCIAL_CATEGORY'],
] as const)('%s', (resource, data, action) => {
  const create = ({ person, companyId }: Owner, body: object = data) =>
    person.http.post(url(companyId, resource)).send(body);
  const change = ({ person, companyId }: Owner, id: string, body: object) =>
    person.http.patch(`${url(companyId, resource)}/${id}`).send(body);
  const list = async ({ person, companyId }: Owner) =>
    (await person.http.get(url(companyId, resource)).expect(200)).body as {
      id: string;
      name: string;
      archived: boolean;
    }[];
  const created = async (target: Owner, body?: object) =>
    (await create(target, body).expect(201)).body.id as string;

  it('cria, renomeia, arquiva e reativa, com auditoria de cada mudança', async () => {
    const target = await owner();
    expect(await list(target)).toEqual([]);
    const id = await created(target, { ...data, name: '  Primeiro  ' });
    await change(target, id, { name: 'Segundo' }).expect(200);
    await change(target, id, { archived: true }).expect(200);
    expect(await list(target)).toEqual([
      expect.objectContaining({ id, name: 'Segundo', archived: true }),
    ]);
    await change(target, id, { archived: false }).expect(200);
    // Repetir o pedido não muda nada nem gera outro registro.
    await change(target, id, { name: 'Segundo', archived: false }).expect(200);
    expect((await list(target))[0]).toMatchObject({ name: 'Segundo', archived: false });
    expect(await actions(target.tenantId)).toEqual([
      'COMPANY_REGISTERED',
      `${action}_CREATED`,
      `${action}_RENAMED`,
      `${action}_ARCHIVED`,
      `${action}_RESTORED`,
    ]);
  });

  it('não repete nome entre os ativos, e arquivar libera o nome', async () => {
    const target = await owner();
    const first = await created(target);
    const { body } = await create(target, { ...data, name: data.name.toUpperCase() }).expect(409);
    expect(body.message).toMatch(/^Já existe/);
    const other = await created(target, { ...data, name: 'Outro' });
    await change(target, other, { name: data.name }).expect(409);

    await change(target, first, { archived: true }).expect(200);
    await created(target);
    await change(target, first, { archived: false }).expect(409);
  });

  it('pedidos simultâneos com o mesmo nome criam um só', async () => {
    const target = await owner();
    const statuses = await Promise.all(
      Array.from({ length: 4 }, async () => (await create(target)).status),
    );
    expect(statuses.sort()).toEqual([201, 409, 409, 409]);
  });

  it.each([
    [{ name: ' ' }],
    [{ name: 'a'.repeat(61) }],
    [{ name: 'a\nb' }],
    [{ kind: 'INVENTADO' }],
  ])('recusa %j', async (invalid) => {
    const target = await owner();
    await create(target, { ...data, ...invalid }).expect(400);
    expect(await list(target)).toEqual([]);
  });

  it('recusa mudança vazia ou de campo que não muda', async () => {
    const target = await owner();
    const id = await created(target);
    await change(target, id, {}).expect(400);
    await change(target, id, { kind: 'OTHER', openingBalance: '9' }).expect(400);
  });

  it('não aceita a empresa de um cliente com o registro de outro', async () => {
    const [victim, attacker] = [await owner(), await owner()];
    const id = await created(victim);
    await change(attacker, id, { archived: true }).expect(404);
    await create({ ...attacker, companyId: victim.companyId }).expect(404);
    expect(await list(victim)).toEqual([expect.objectContaining({ id, archived: false })]);
  });

  it('sem o registro de auditoria, nada é gravado', async () => {
    const target = await owner();
    const id = await created(target);
    const audit = test.app.get(AuditService, { strict: false });
    const record = vi.spyOn(audit, 'record').mockRejectedValue(new Error('falha simulada'));
    await create(target, { ...data, name: 'Novo' }).expect(500);
    await change(target, id, { archived: true }).expect(500);
    record.mockRestore();
    expect(await list(target)).toEqual([expect.objectContaining({ id, archived: false })]);
  });

  it('membro sem permissão não lê nem muda', async () => {
    const target = await owner();
    const member = await new Person(test).join();
    await member.ownTenant('MEMBER', target.tenantId);
    const guest = { ...target, person: member };
    const { body } = await member.http.get(url(target.companyId, resource)).expect(403);
    expect(body.code).toBe('PERMISSION_DENIED');
    await create(guest).expect(403);
    await change(guest, randomUUID(), { archived: true }).expect(403);
  });

  it('sem o recurso financeiro, nega até ao dono', async () => {
    const person = await new Person(test).join();
    await person.ownTenant();
    const { body } = await person.http.get(url(randomUUID(), resource)).expect(403);
    expect(body.code).toBe('CAPABILITY_DISABLED');
  });

  it('o banco não permite apagar', async () => {
    const target = await owner();
    await created(target);
    const table = action.toLowerCase();
    await expect(
      test.database.withTenant(target.tenantId, (tx) =>
        tx.$executeRawUnsafe(`DELETE FROM ${table}`),
      ),
    ).rejects.toThrow(/permission/);
  });
});

describe('saldo inicial', () => {
  const create = ({ person, companyId }: Owner, body: object) =>
    person.http.post(url(companyId, 'financial-accounts')).send({ ...ACCOUNT, ...body });

  it('volta com a data e o valor exatos', async () => {
    const target = await owner();
    const { body } = await create(target, { openingBalance: '-9999999999999.99' }).expect(201);
    expect(body).toMatchObject({ openingBalance: '-9999999999999.99', openingDate: '2025-01-31' });
    const other = await create(target, { name: 'Caixa', kind: 'CASH' }).expect(201);
    expect(other.body.openingBalance).toBe('1234.50');
  });

  it.each([
    [{ openingBalance: 10.5 }],
    [{ openingBalance: '10,50' }],
    [{ openingBalance: '10.505' }],
    [{ openingDate: '2999-01-01' }],
    [{ openingDate: '2025-02-30' }],
  ])('recusa %j', async (invalid) => {
    await create(await owner(), invalid).expect(400);
  });

  it('não pode ser alterado depois, nem pelo banco', async () => {
    const target = await owner();
    await create(target, {}).expect(201);
    await expect(
      test.database.withTenant(target.tenantId, (tx) =>
        tx.financialAccount.updateMany({ data: { openingBalance: 0 } }),
      ),
    ).rejects.toThrow(/permission/);
  });
});

it('receita e despesa podem ter categorias de mesmo nome', async () => {
  const { person, companyId } = await owner();
  const path = url(companyId, 'financial-categories');
  await person.http.post(path).send(CATEGORY).expect(201);
  await person.http
    .post(path)
    .send({ ...CATEGORY, kind: 'EXPENSE' })
    .expect(201);
});

describe('subcategorias', () => {
  const path = (companyId: string) => url(companyId, 'financial-categories');
  async function tree() {
    const target = await owner();
    const { person, companyId } = target;
    const create = (name: string, parentId: string | null = null, kind = 'EXPENSE') =>
      person.http.post(path(companyId)).send({ name, kind, parentId });
    const created = async (name: string, parentId?: string) =>
      (await create(name, parentId).expect(201)).body.id as string;
    const change = (id: string, body: object) =>
      person.http.patch(`${path(companyId)}/${id}`).send(body);
    const parents = async () => {
      const { body } = await person.http.get(path(companyId)).expect(200);
      return Object.fromEntries(
        (body as { name: string; parentId: string | null }[]).map((item) => [
          item.name,
          item.parentId,
        ]),
      );
    };
    return { ...target, create, created, change, parents };
  }

  it('cria dentro de outra, muda de lugar e volta a ser principal, com auditoria', async () => {
    const { tenantId, created, change, parents } = await tree();
    const care = await created('Manutenção');
    const home = await created('Casa');
    const oil = await created('Troca de óleo', care);
    const filter = await created('Filtro', oil);
    expect(await parents()).toEqual({
      Manutenção: null,
      Casa: null,
      'Troca de óleo': care,
      Filtro: oil,
    });
    await change(filter, { parentId: home }).expect(200);
    await change(filter, { parentId: home }).expect(200);
    await change(oil, { name: 'Óleo' }).expect(200);
    await change(care, { parentId: null }).expect(200);
    await change(oil, { parentId: null }).expect(200);
    expect(await parents()).toEqual({ Manutenção: null, Casa: null, Óleo: null, Filtro: home });
    expect((await actions(tenantId)).slice(5)).toEqual([
      'FINANCIAL_CATEGORY_MOVED',
      'FINANCIAL_CATEGORY_RENAMED',
      'FINANCIAL_CATEGORY_MOVED',
    ]);
  });

  it('nunca fica dentro dela mesma, nem com pedidos simultâneos', async () => {
    const { created, change, parents } = await tree();
    const [a, b] = [await created('A'), await created('B')];
    const child = await created('Filha', a);
    await change(a, { parentId: a }).expect(409);
    await change(a, { parentId: child }).expect(409);
    const statuses = await Promise.all([
      change(a, { parentId: b }).then(({ status }) => status),
      change(b, { parentId: a }).then(({ status }) => status),
    ]);
    expect(statuses.sort()).toEqual([200, 409]);
    const { A, B } = await parents();
    expect([A, B].filter((parent) => parent === null)).toHaveLength(1);
  });

  it('a categoria pai é do mesmo tipo e da mesma empresa', async () => {
    const { tenantId, create, created, change } = await tree();
    const other = await tree();
    const [care, foreign] = [await created('Manutenção'), await other.created('Manutenção')];
    const { body } = await create('Vendas', care, 'INCOME').expect(409);
    expect(body.message).toMatch(/mesmo tipo/);
    await create('Óleo', foreign).expect(404);
    await create('Óleo', randomUUID()).expect(404);
    await create('Óleo', 'errado').expect(400);
    await change(care, { parentId: foreign }).expect(404);
    // O banco também recusa, sem depender da API.
    await expect(
      test.database.withTenant(tenantId, (tx) =>
        tx.financialCategory.updateMany({ data: { parentId: foreign } }),
      ),
    ).rejects.toThrow();
  });

  it('uma categoria ativa não fica dentro de uma arquivada', async () => {
    const { create, created, change } = await tree();
    const care = await created('Manutenção');
    const oil = await created('Óleo', care);
    const { body } = await change(care, { archived: true }).expect(409);
    expect(body.message).toMatch(/subcategorias ativas/);
    await change(oil, { archived: true }).expect(200);
    await change(care, { archived: true }).expect(200);
    await create('Pneus', care).expect(409);
    await change(oil, { archived: false }).expect(409);
    // Reativar já fora da arquivada resolve num pedido só.
    await change(oil, { archived: false, parentId: null }).expect(200);
  });
});
