import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Person } from './person.ts';
import { found, startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;
let person: Person;
let path: string;
let tenantId: string;

beforeAll(async () => {
  test = await startTestApp();
});

afterAll(() => test.app.close());

beforeEach(async () => {
  test.registry.answer = { status: 'unavailable' };
  person = await new Person(test).join();
  const registered = await person.registerCompany();
  tenantId = registered.tenantId;
  path = `/v1/companies/${registered.companyId}`;
});

interface Body {
  activities: { code: string; name: string }[];
  features: { feature: string; enabled: boolean }[];
}

const company = async () => (await person.http.get('/v1/companies').expect(200)).body[0] as Body;

const codesOf = ({ activities }: Body) => activities.map(({ code }) => code);

const enabled = ({ features }: Body) =>
  features.filter((item) => item.enabled).map(({ feature }) => feature);

const change = (codes: unknown) => person.http.put(`${path}/activities`).send({ codes });

const setFeature = (feature: string, value: unknown) =>
  person.http.put(`${path}/features/${feature}`).send({ enabled: value });

const audited = (action: 'COMPANY_ACTIVITIES_CHANGED' | 'COMPANY_FEATURE_CHANGED') =>
  test.database.withTenant(tenantId, (tx) => tx.auditEvent.count({ where: { tenantId, action } }));

const EVERYTHING = ['VEHICLES', 'DRIVER_SHIFTS', 'APPOINTMENTS', 'STOCK'];

describe('no cadastro da empresa', () => {
  it('as atividades do CNPJ entram sozinhas, sem as que não existem no catálogo', async () => {
    test.registry.answer = found('9602501', '0000000', '4772500');
    const other = await new Person(test).join();
    await other.registerCompany();
    const { body } = await other.http.get('/v1/companies').expect(200);
    expect(body[0].activities).toEqual([
      { code: '9602501', name: 'Cabeleireiros, manicure e pedicure' },
      { code: '4772500', name: expect.stringContaining('cosméticos') },
    ]);
    expect(enabled(body[0])).toEqual(['APPOINTMENTS', 'STOCK']);
  });

  it('se a consulta não responde, a empresa nasce sem atividades e com tudo à mostra', async () => {
    const body = await company();
    expect(body.activities).toEqual([]);
    expect(enabled(body)).toEqual(EVERYTHING);
  });
});

describe('consulta pelo CNPJ', () => {
  const lookUp = () => person.http.post(`${path}/activities/lookup`);

  it('troca as atividades pelas da Receita', async () => {
    await change(['4712100']).expect(200);
    test.registry.answer = found('4930201');
    const { body } = await lookUp().expect(200);
    expect(codesOf(body)).toEqual(['4930201']);
    expect(enabled(body)).toEqual(['VEHICLES', 'APPOINTMENTS', 'STOCK']);
  });

  it.each([
    ['CNPJ não encontrado', { status: 'not-found' }, 404],
    ['só código desconhecido', found('0000000'), 404],
    ['consulta fora do ar', { status: 'unavailable' }, 503],
  ])('%s: avisa e mantém o que havia', async (_name, answer, status) => {
    await change(['4712100']).expect(200);
    test.registry.answer = answer as typeof test.registry.answer;
    const { body } = await lookUp().expect(status);
    expect(body.message).toMatch(/escolha as atividades na lista/);
    expect((await company()).activities).toHaveLength(1);
  });
});

describe('escolha na lista', () => {
  it('guarda na ordem, com a principal em primeiro, e não audita a repetição', async () => {
    const { body } = await change(['4712100', '4930201']).expect(200);
    expect(codesOf(body)).toEqual(['4712100', '4930201']);
    expect(await company()).toMatchObject(body);
    await change(['4712100', '4930201']).expect(200, body);
    expect(await audited('COMPANY_ACTIVITIES_CHANGED')).toBe(1);
  });

  it.each([
    ['código inexistente', ['1234567'], /não encontrada/],
    ['código repetido', ['4712100', '4712100'], /repetida/],
    ['formato errado', ['4712-1/00'], /inválido/],
    ['sem lista', undefined, /Informe as atividades/],
  ])('recusa %s', async (_name, codes, message) => {
    const { body } = await change(codes).expect(400);
    expect(body.message).toMatch(message);
  });

  it('mudanças simultâneas não se misturam', async () => {
    const lists = [['4712100', '4930201'], ['9602501'], ['4930201', '4712100']];
    const answers = await Promise.all(lists.map((codes) => change(codes)));
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(lists).toContainEqual(codesOf(await company()));
  });

  it('acha pelo nome popular, sem acento', async () => {
    const { body } = await person.http.get('/v1/cnaes').query({ text: 'salao' }).expect(200);
    expect(body[0].code).toBe('9602501');
    await person.http.get('/v1/cnaes').query({ text: 'a' }).expect(200, []);
    await person.http.get('/v1/cnaes').expect(200, []);
    // Serve também para quem ainda não cadastrou a empresa, e diz o que o ramo usa.
    const visitor = new Person(test);
    await visitor.http.get('/v1/cnaes').query({ text: 'salao' }).expect(401);
    await visitor.join();
    const found = await visitor.http.get('/v1/cnaes').query({ text: 'salao' }).expect(200);
    expect(found.body[0]).toMatchObject({ features: ['APPOINTMENTS', 'STOCK'] });
  });
});

describe('ligar e desligar', () => {
  it('a escolha vale mais que o ramo e pode ser desfeita', async () => {
    await change(['4712100']).expect(200);
    expect(enabled((await setFeature('VEHICLES', true).expect(200)).body)).toEqual([
      'VEHICLES',
      'STOCK',
    ]);
    await setFeature('VEHICLES', true).expect(200);
    expect(await audited('COMPANY_FEATURE_CHANGED')).toBe(1);
    expect(enabled((await setFeature('VEHICLES', false).expect(200)).body)).toEqual(['STOCK']);
    expect(await audited('COMPANY_FEATURE_CHANGED')).toBe(2);
  });

  it('a escolha continua depois de mudar de ramo', async () => {
    await change(['4712100']).expect(200);
    await setFeature('VEHICLES', true).expect(200);
    expect(enabled((await change(['9602501']).expect(200)).body)).toEqual([
      'VEHICLES',
      'APPOINTMENTS',
      'STOCK',
    ]);
  });

  it('a escolha igual ao que o novo ramo sugere deixa de contar', async () => {
    await change(['4712100']).expect(200);
    await setFeature('VEHICLES', true).expect(200);
    await change(['4930201']).expect(200);
    expect(enabled((await change(['4712100']).expect(200)).body)).toEqual(['STOCK']);
  });

  it('desligar só esconde: os dados e as rotas continuam', async () => {
    await person.http
      .post(`${path}/vehicles`)
      .send({
        id: randomUUID(),
        name: 'Carro fictício',
        fuels: [{ fuel: 'GASOLINE' }],
        odometer: 1000,
      })
      .expect(201);
    await setFeature('VEHICLES', false).expect(200);
    const { body } = await person.http.get(`${path}/vehicles`).expect(200);
    expect(body).toHaveLength(1);
  });

  it('recusa parte desconhecida e valor que não é sim ou não', async () => {
    await setFeature('FOGUETE', true).expect(400);
    await setFeature('STOCK', 'sim').expect(400);
  });
});

it('quem só participa da empresa não muda nada', async () => {
  const member = await new Person(test).join();
  await member.ownTenant('MEMBER', tenantId);
  await member.http.put(`${path}/activities`).send({ codes: [] }).expect(403);
  await member.http.post(`${path}/activities/lookup`).expect(403);
  await member.http.put(`${path}/features/STOCK`).send({ enabled: false }).expect(403);
});
