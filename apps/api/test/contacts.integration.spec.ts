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

const CPF = '529.982.247-25';

interface Contact {
  id: string;
  name: string;
  document: string | null;
  email: string | null;
  phone: string | null;
  isCustomer: boolean;
  isSupplier: boolean;
  archived: boolean;
}

async function owner() {
  const person = await new Person(test).join();
  return { person, ...(await person.registerCompany()) };
}
type Owner = Awaited<ReturnType<typeof owner>>;

const url = ({ companyId }: Owner, path = '') => `/v1/companies/${companyId}/contacts${path}`;

const create = (target: Owner, data: object = {}) =>
  target.person.http.post(url(target)).send({ name: 'Maria Fictícia', ...data });

const created = async (target: Owner, data?: object) =>
  (await create(target, data).expect(201)).body as Contact;

const change = (target: Owner, id: string, data: object) =>
  target.person.http.patch(url(target, `/${id}`)).send(data);

const list = async (target: Owner) =>
  (await target.person.http.get(url(target)).expect(200)).body as Contact[];

const actions = (tenantId: string) =>
  test.database.withTenant(tenantId, async (tx) =>
    (await tx.auditEvent.findMany({ orderBy: { occurredAt: 'asc' } }))
      .map(({ action }) => action)
      .filter((action) => action.startsWith('CONTACT')),
  );

describe('cadastro', () => {
  it('só o nome é obrigatório, e o resto é gravado sem pontuação', async () => {
    const target = await owner();
    expect(await created(target, { name: '  Só nome ' })).toMatchObject({
      name: 'Só nome',
      document: null,
      email: null,
      phone: null,
      archived: false,
    });
    expect(
      await created(target, {
        name: 'Completa',
        document: '12.abc.345/01DE-35',
        email: ' ana@example.com ',
        phone: '+55 (11) 98765-4321',
      }),
    ).toMatchObject({
      document: '12ABC34501DE35',
      email: 'ana@example.com',
      phone: '11987654321',
    });
    expect((await list(target)).map(({ name }) => name)).toEqual(['Completa', 'Só nome']);
  });

  it('muda só o que veio, texto vazio apaga, e arquivar pode ser desfeito', async () => {
    const target = await owner();
    const { id } = await created(target, { document: CPF, email: 'ana@example.com' });
    const changed = await change(target, id, { email: '', phone: '1133334444' }).expect(200);
    expect(changed.body).toMatchObject({
      name: 'Maria Fictícia',
      document: '52998224725',
      email: null,
      phone: '1133334444',
    });
    await change(target, id, { archived: true }).expect(200);
    await change(target, id, { archived: false }).expect(200);
    // Repetir o pedido não muda nada nem gera outro registro.
    await change(target, id, { phone: '(11) 3333-4444', archived: false }).expect(200);
    expect(await actions(target.tenantId)).toEqual([
      'CONTACT_CREATED',
      'CONTACT_CHANGED',
      'CONTACT_ARCHIVED',
      'CONTACT_RESTORED',
    ]);
  });

  it('é cliente, fornecedor ou os dois, e o uso acrescenta o que faltava', async () => {
    const target = await owner();
    // Sem dizer, como faz o app, vale para os dois.
    expect(await created(target, { name: 'Sem dizer' })).toMatchObject({
      isCustomer: true,
      isSupplier: true,
    });
    await create(target, { isCustomer: false, isSupplier: false }).expect(400);
    const { id } = await created(target, { isSupplier: false });
    const refused = await change(target, id, { isCustomer: false }).expect(400);
    expect(refused.body).toMatchObject({
      message: 'Marque se é cliente, fornecedor ou colaborador.',
    });
    // Ao ser escolhido como fornecedor de um produto, passa a ser os dois.
    await target.person.http
      .post(`/v1/companies/${target.companyId}/products`)
      .send({ name: 'Farinha', kind: 'PRODUCT', supplierId: id })
      .expect(201);
    expect((await list(target)).find((contact) => contact.id === id)).toMatchObject({
      isCustomer: true,
      isSupplier: true,
    });
  });

  it('não repete nome nem documento entre os ativos', async () => {
    const target = await owner();
    const { id } = await created(target, { document: CPF });
    await create(target, { name: 'MARIA FICTÍCIA' }).expect(409);
    await create(target, { name: 'Outra', document: CPF }).expect(409);
    const other = await created(target, { name: 'Outra' });
    await change(target, other.id, { document: CPF }).expect(409);
    await change(target, id, { archived: true }).expect(200);
    await change(target, other.id, { document: CPF }).expect(200);
    await change(target, id, { archived: false }).expect(409);
  });

  it('com o identificador de quem envia, repetir o pedido não duplica nem desfaz edição', async () => {
    const target = await owner();
    const id = randomUUID();
    // O app pode repetir o envio antes de a primeira resposta chegar.
    const answers = await Promise.all([create(target, { id }), create(target, { id })]);
    expect(answers.map(({ status }) => status)).toEqual([201, 201]);
    await change(target, id, { name: 'Maria Editada' }).expect(200);
    expect(await created(target, { id })).toMatchObject({ id, name: 'Maria Editada' });
    expect(await list(target)).toHaveLength(1);
    expect(await actions(target.tenantId)).toEqual(['CONTACT_CREATED', 'CONTACT_CHANGED']);
    // O identificador só vale dentro do tenant.
    expect(await created(await owner(), { id })).toMatchObject({ name: 'Maria Fictícia' });
  });

  it.each([
    [{ name: ' ' }],
    [{ id: 'abc' }],
    [{ name: 'a'.repeat(121) }],
    [{ document: '529.982.247-24' }],
    [{ document: 52998224725 }],
    [{ email: 'ana' }],
    [{ phone: '98765-4321' }],
  ])('recusa %j', async (invalid) => {
    const target = await owner();
    await create(target, invalid).expect(400);
    const { id } = await created(target);
    await change(target, id, invalid).expect(400);
    await change(target, id, {}).expect(400);
    expect(await list(target)).toMatchObject([{ name: 'Maria Fictícia', document: null }]);
  });

  it('membro sem permissão não lê nem muda', async () => {
    const target = await owner();
    const { id } = await created(target);
    const member = await new Person(test).join();
    await member.ownTenant('MEMBER', target.tenantId);
    const guest = { ...target, person: member };
    await member.http.get(url(target)).expect(403);
    await create(guest).expect(403);
    await change(guest, id, { archived: true }).expect(403);
  });

  it('sem o registro de auditoria, nada é gravado', async () => {
    const target = await owner();
    const { id } = await created(target);
    const audit = test.app.get(AuditService, { strict: false });
    const record = vi.spyOn(audit, 'record').mockRejectedValue(new Error('falha simulada'));
    await create(target, { name: 'Nova' }).expect(500);
    await change(target, id, { archived: true }).expect(500);
    record.mockRestore();
    expect(await list(target)).toMatchObject([{ id, archived: false }]);
  });

  it('o banco recusa exclusão e troca de empresa', async () => {
    const target = await owner();
    await created(target);
    for (const sql of ['DELETE FROM person', 'UPDATE person SET company_id = id']) {
      await expect(
        test.database.withTenant(target.tenantId, (tx) => tx.$executeRawUnsafe(sql)),
      ).rejects.toThrow(/permission/);
    }
  });
});

describe('ligação com os valores a pagar e a receber', () => {
  async function trader() {
    const target = await owner();
    const { body } = await target.person.http
      .post(`/v1/companies/${target.companyId}/financial-categories`)
      .send({ name: 'Vendas', kind: 'INCOME' })
      .expect(201);
    const base = `/v1/companies/${target.companyId}/financial-titles`;
    const send = (path: string, data: object) =>
      target.person.http.post(`${base}${path}`).send({
        id: randomUUID(),
        categoryId: body.id,
        amount: '100',
        description: 'Encomenda fictícia',
        competenceDate: '2025-01-05',
        dueDate: '2025-02-10',
        ...data,
      });
    return {
      ...target,
      title: (data: object) => send('', data),
      installments: (data: object) => send('/installments', { installments: 2, ...data }),
      titles: async (query: object = {}) =>
        (await target.person.http.get(base).query(query).expect(200)).body as {
          receivable: string;
          titles: { id: string; contact: { id: string; name: string } | null }[];
        },
      base,
    };
  }

  it('o título e as parcelas guardam o cadastro, e a lista pode ser só de um', async () => {
    const target = await trader();
    const maria = await created(target);
    const other = await created(target, { name: 'Outra' });
    const contact = { id: maria.id, name: maria.name };
    const single = await target.title({ contactId: maria.id }).expect(201);
    expect(single.body.contact).toEqual(contact);
    const plan = await target.installments({ contactId: maria.id, amount: '50' }).expect(201);
    expect(plan.body).toMatchObject([{ contact }, { contact }]);
    await target.title({ contactId: other.id }).expect(201);
    expect((await target.title({}).expect(201)).body.contact).toBeNull();

    expect((await target.titles()).receivable).toBe('350.00');
    expect(await target.titles({ contactId: maria.id })).toMatchObject({ receivable: '150.00' });
    expect((await target.titles({ contactId: maria.id, month: '2025-03' })).titles).toHaveLength(1);
    expect((await target.titles({ contactId: randomUUID() })).titles).toEqual([]);
    await target.person.http.get(target.base).query({ contactId: 'x' }).expect(400);
  });

  it('o nome novo aparece nos títulos antigos', async () => {
    const target = await trader();
    const { id } = await created(target);
    await target.title({ contactId: id }).expect(201);
    await change(target, id, { name: 'Maria da Silva' }).expect(200);
    expect((await target.titles()).titles[0]!.contact!.name).toBe('Maria da Silva');
  });

  it('repetir o pedido com outro cadastro é recusado', async () => {
    const target = await trader();
    const contactId = (await created(target)).id;
    const id = randomUUID();
    await target.title({ id, contactId }).expect(201);
    await target.title({ id, contactId }).expect(201);
    await target.title({ id }).expect(409);
  });

  it('não aceita cadastro arquivado nem de outro cliente do sistema', async () => {
    const [target, stranger] = [await trader(), await owner()];
    const foreign = await created(stranger);
    await target.title({ contactId: foreign.id }).expect(404);
    await target.installments({ contactId: foreign.id }).expect(404);
    const { id } = await created(target);
    await change(target, id, { archived: true }).expect(200);
    await target.title({ contactId: id }).expect(409);
    expect((await target.titles()).titles).toEqual([]);
  });

  describe('nos lançamentos', () => {
    async function cashier() {
      const target = await trader();
      const company = `/v1/companies/${target.companyId}`;
      const send = async (path: string, data: object, status = 201) =>
        (await target.person.http.post(`${company}/${path}`).send(data).expect(status)).body as {
          id: string;
          contact: { id: string; name: string } | null;
        };
      const account = await send('financial-accounts', {
        name: 'Caixa',
        kind: 'CASH',
        openingBalance: '0',
        openingDate: '2025-01-01',
      });
      const payment = {
        accountId: account.id,
        amount: '100',
        paymentDate: '2025-01-05',
      };
      const { body: categories } = await target.person.http.get(`${company}/financial-categories`);
      return {
        ...target,
        payment,
        send,
        entry: (data: object, status?: number) =>
          send(
            'financial-entries',
            {
              ...payment,
              id: randomUUID(),
              categoryId: categories[0].id,
              description: 'Venda fictícia',
              competenceDate: '2025-01-05',
              ...data,
            },
            status,
          ),
        entries: async () =>
          (await target.person.http.get(`${company}/financial-entries?month=2025-01`)).body
            .entries as { contact: { name: string } | null }[],
      };
    }

    it('o lançamento guarda o cadastro, que é opcional', async () => {
      const target = await cashier();
      const { id, name } = await created(target);
      expect((await target.entry({ contactId: id })).contact).toEqual({ id, name });
      expect((await target.entry({})).contact).toBeNull();
      expect((await target.entries()).map(({ contact }) => contact?.name ?? null).sort()).toEqual([
        name,
        null,
      ]);
    });

    it('a baixa mostra o cadastro do título', async () => {
      const target = await cashier();
      const { id, name } = await created(target);
      const title = await target.title({ contactId: id }).expect(201);
      const settlement = { ...target.payment, id: randomUUID() };
      const path = `financial-titles/${title.body.id}/settlements`;
      await target.send(path, settlement);
      await target.send(path, settlement);
      expect(await target.entries()).toMatchObject([{ contact: { id, name } }]);
    });

    it('recusa cadastro arquivado, de outro cliente ou trocado ao repetir o pedido', async () => {
      const [target, stranger] = [await cashier(), await owner()];
      const foreign = await created(stranger);
      await target.entry({ contactId: foreign.id }, 404);
      await target.entry({ contactId: 'x' }, 400);
      const { id: contactId } = await created(target);
      const id = randomUUID();
      await target.entry({ id, contactId });
      await target.entry({ id, contactId });
      await target.entry({ id }, 409);
      await change(target, contactId, { archived: true }).expect(200);
      await target.entry({ contactId }, 409);
      expect(await target.entries()).toHaveLength(1);
    });
  });
});
