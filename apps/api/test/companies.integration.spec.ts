import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CompaniesService } from '../src/modules/enterprise/companies/companies.service.ts';
import { AuditService } from '../src/modules/platform/index.ts';
import { Person } from './person.ts';
import { found, startTestApp, type TestApp } from './test-app.ts';

const CNPJ = '12.ABC.345/01DE-35';
const OTHER_CNPJ = '11.222.333/0001-81';
const data = {
  cnpj: CNPJ,
  legalName: 'Empresa Fictícia',
  tradeName: 'Loja Fictícia',
  meiSince: '2024-03-15',
};

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

const register = (person: Person, body: object = data) =>
  person.http.post('/v1/companies').send(body);

async function countRows(tenantId: string) {
  return test.database.withTenant(tenantId, async (tx) => [
    await tx.tenant.count(),
    await tx.membership.count(),
    await tx.organization.count(),
    await tx.company.count(),
    await tx.establishment.count(),
    await tx.companyProfile.count(),
  ]);
}

async function onlyTenant(person: Person): Promise<string> {
  const { body } = await person.http.get('/v1/me').expect(200);
  expect(body.memberships).toHaveLength(1);
  return body.memberships[0].tenantId as string;
}

describe('consulta antes do cadastro', () => {
  const lookUp = (person: Person, cnpj: unknown = CNPJ) =>
    person.http.post('/v1/companies/lookup').send({ cnpj });

  it('devolve o que preenche o formulário e não grava nada', async () => {
    const person = await new Person(test).join();
    const { body } = await lookUp(person).expect(200);
    expect(body).toEqual({
      ...{ legalName: 'EMPRESA FICTICIA', tradeName: null },
      ...{ isMei: true, meiSince: '2024-03-15' },
      activities: [
        {
          ...{ code: '4923001', name: 'Serviço de táxi' },
          features: ['VEHICLES', 'DRIVER_SHIFTS', 'APPOINTMENTS', 'STOCK'],
        },
      ],
    });
    const me = await person.http.get('/v1/me').expect(200);
    expect(me.body.memberships).toEqual([]);
  });

  it('exige sessão e um CNPJ válido', async () => {
    await lookUp(new Person(test)).expect(401);
    const person = await new Person(test).join();
    const { body } = await lookUp(person, '12ABC34501DE36').expect(400);
    expect(body.message).toMatch(/CNPJ inválido/);
  });

  it.each([
    ['not-found', 404],
    ['unavailable', 503],
  ] as const)('%s: diz para preencher à mão', async (status, code) => {
    test.registry.answer = { status };
    const { body } = await lookUp(await new Person(test).join()).expect(code);
    test.registry.answer = found('4923001');
    expect(body.message).toMatch(/[Pp]reencha os dados/);
  });
});

describe('cadastro da empresa', () => {
  it('cria os quatro níveis e o perfil de MEI, com o usuário como dono, e ativa o tenant na sessão', async () => {
    const person = await new Person(test).join();
    const { body } = await register(person).expect(201);
    expect(body).toMatchObject([
      {
        legalName: 'Empresa Fictícia',
        establishments: [{ cnpj: '12ABC34501DE35', tradeName: 'Loja Fictícia' }],
        currentProfile: {
          validFrom: '2024-03-15',
          validTo: null,
          legalNature: { code: '2135', name: 'Empresário (Individual)' },
          framework: 'MEI',
          size: 'ME',
          taxRegime: 'SIMPLES_NACIONAL',
          taxMethod: 'SIMEI',
        },
      },
    ]);
    const tenantId = await onlyTenant(person);
    await person.http.get('/v1/scope').expect(200, { tenantId, role: 'OWNER' });
    await person.http.get('/v1/companies').expect(200, body);
    expect(await countRows(tenantId)).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it('exige sessão', async () => {
    await register(new Person(test)).expect(401);
  });

  it('nome fantasia é opcional', async () => {
    const person = await new Person(test).join();
    const { body } = await register(person, { ...data, tradeName: '  ' }).expect(201);
    expect(body[0].establishments[0].tradeName).toBeNull();
  });

  it.each([
    ['CNPJ inválido', { cnpj: '12ABC34501DE36' }, /CNPJ inválido/],
    ['CNPJ de outro tipo', { cnpj: 11222333000181 }, /CNPJ inválido/],
    ['data anterior ao MEI', { meiSince: '2009-06-30' }, /desde quando é MEI/],
    ['data futura', { meiSince: '2999-01-01' }, /desde quando é MEI/],
    ['data inexistente', { meiSince: '2025-02-30' }, /desde quando é MEI/],
    ['nome vazio', { legalName: '   ' }, /nome empresarial/],
    ['caractere de controle', { tradeName: 'a\0b' }, /Nome fantasia/],
    ['nome longo', { legalName: 'x'.repeat(151) }, /nome empresarial/],
  ])('recusa %s e não grava nada', async (_name, change, message) => {
    const person = await new Person(test).join();
    const { body } = await register(person, { ...data, ...change }).expect(400);
    expect(body.message).toMatch(message);
    const me = await person.http.get('/v1/me').expect(200);
    expect(me.body.memberships).toEqual([]);
  });
});

describe('atomicidade', () => {
  it('falha ao gravar o perfil não deixa registros, e uma nova tentativa funciona', async () => {
    const person = await new Person(test).join();
    // Sem a validação da API, o banco recusa a data só ao gravar o perfil.
    const act = test.app
      .get(CompaniesService)
      .register(await person.userId(), { ...data, cnpj: '12ABC34501DE35', meiSince: 'invalida' });
    await expect(act).rejects.toThrow();
    const me = await person.http.get('/v1/me').expect(200);
    expect(me.body.memberships).toEqual([]);

    await register(person).expect(201);
    expect(await countRows(await onlyTenant(person))).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it('sem o registro de auditoria, o cadastro não acontece', async () => {
    const person = await new Person(test).join();
    const audit = test.app.get(AuditService, { strict: false });
    const record = vi.spyOn(audit, 'record').mockRejectedValueOnce(new Error('falha simulada'));
    await register(person).expect(500);
    expect(record).toHaveBeenCalledOnce();
    record.mockRestore();
    const me = await person.http.get('/v1/me').expect(200);
    expect(me.body.memberships).toEqual([]);
  });
});

describe('repetição', () => {
  it('com o mesmo CNPJ devolve o cadastro existente, sem alterá-lo', async () => {
    const person = await new Person(test).join();
    const first = await register(person).expect(201);
    const again = await register(person, {
      ...data,
      cnpj: '12abc34501de35',
      legalName: 'Outro nome',
    }).expect(201);
    expect(again.body).toEqual(first.body);
    expect(await countRows(await onlyTenant(person))).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it('pedidos simultâneos criam uma única empresa', async () => {
    const person = await new Person(test).join();
    const responses = await Promise.all(Array.from({ length: 5 }, () => register(person)));
    expect(responses.map((response) => response.status)).toEqual([201, 201, 201, 201, 201]);
    expect(await countRows(await onlyTenant(person))).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it('recusa outro CNPJ na mesma conta', async () => {
    const person = await new Person(test).join();
    await register(person).expect(201);
    await register(person, { ...data, cnpj: OTHER_CNPJ }).expect(409);
    expect(await countRows(await onlyTenant(person))).toEqual([1, 1, 1, 1, 1, 1]);
  });
});

describe('isolamento', () => {
  it('o mesmo CNPJ em outra conta não revela nem compartilha o cadastro', async () => {
    const [ana, bia] = [await new Person(test).join(), await new Person(test).join()];
    const first = await register(ana).expect(201);
    const second = await register(bia, { ...data, legalName: 'Empresa da Bia' }).expect(201);
    expect(second.body[0].id).not.toBe(first.body[0].id);
    expect(second.body[0].legalName).toBe('Empresa da Bia');
    await ana.http.get('/v1/companies').expect(200, first.body);
  });

  it('ignora tenantId enviado no cadastro e na consulta', async () => {
    const [victim, attacker] = [await new Person(test).join(), await new Person(test).join()];
    await register(victim).expect(201);
    const tenantId = await onlyTenant(victim);
    const { body } = await register(attacker, { ...data, tenantId, id: tenantId }).expect(201);
    expect(await onlyTenant(attacker)).not.toBe(tenantId);
    await attacker.http.get('/v1/companies').query({ tenantId }).expect(200, body);
    expect(await countRows(tenantId)).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it('o banco recusa referência a uma empresa de outro tenant', async () => {
    const [ana, bia] = [await new Person(test).join(), await new Person(test).join()];
    const { body } = await register(ana).expect(201);
    await register(bia).expect(201);
    const [anaTenant, biaTenant] = [await onlyTenant(ana), await onlyTenant(bia)];
    const establishment = {
      id: crypto.randomUUID(),
      companyId: body[0].id,
      cnpj: '11222333000181',
    };
    const insert = (scope: string, tenantId: string) =>
      test.database.withTenant(scope, (tx) =>
        tx.establishment.create({ data: { ...establishment, tenantId } }),
      );
    await expect(insert(biaTenant, biaTenant)).rejects.toMatchObject({ code: 'P2003' });
    await expect(insert(biaTenant, anaTenant)).rejects.toThrow(/row-level security/);
  });

  it('o banco recusa CNPJ fora do formato', async () => {
    const person = await new Person(test).join();
    const { body } = await register(person).expect(201);
    const tenantId = await onlyTenant(person);
    const act = test.database.withTenant(tenantId, (tx) =>
      tx.establishment.create({
        data: {
          tenantId,
          id: crypto.randomUUID(),
          companyId: body[0].id,
          cnpj: '11.222.333/0001-81',
        },
      }),
    );
    await expect(act).rejects.toThrow(/establishment_cnpj_format/);
  });
});
