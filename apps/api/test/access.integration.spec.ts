import { randomUUID } from 'node:crypto';
import { Controller, Get } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

/** Rota sem `@Access`, como a de quem esquecer a declaração. */
@Controller('sem-declaracao')
class UndeclaredController {
  @Get()
  read() {
    return { ok: true };
  }
}

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp({ controllers: [UndeclaredController] });
});
afterAll(() => test.app.close());

const activate = (person: Person, tenantId: unknown) =>
  person.http.post('/v1/me/active-tenant').send({ tenantId });

describe('acesso padrão', () => {
  it('rota sem declaração exige sessão e vínculo', async () => {
    const person = new Person(test);
    await person.http.get('/v1/sem-declaracao').expect(401);
    await person.join();
    await person.http.get('/v1/sem-declaracao').expect(403);
    await person.ownTenant();
    await person.http.get('/v1/sem-declaracao').expect(200);
  });
});

describe('escopo', () => {
  it('usa o único vínculo e informa o papel', async () => {
    const person = await new Person(test).join();
    const tenantId = await person.ownTenant('MEMBER');
    await person.http.get('/v1/scope').expect(200, { tenantId, role: 'MEMBER' });
  });

  it('com vários vínculos, exige a escolha e a guarda na sessão', async () => {
    const person = await new Person(test).join();
    await person.ownTenant();
    const second = await person.ownTenant('MEMBER');
    await person.http.get('/v1/scope').expect(403);
    await activate(person, second).expect(204);
    await person.http.get('/v1/scope').expect(200, { tenantId: second, role: 'MEMBER' });
    const { body } = await person.http.get('/v1/me').expect(200);
    expect(body.memberships).toHaveLength(2);
    expect(body.activeTenantId).toBe(second);
  });

  it('a escolha vale só para aquela sessão', async () => {
    const person = await new Person(test).join();
    const first = await person.ownTenant();
    await person.ownTenant();
    await activate(person, first).expect(204);
    const other = person.device();
    await person.signIn(undefined, other).expect(200);
    await other.get('/v1/scope').expect(403);
  });
});

describe('tentativas de acesso indevido', () => {
  it('não ativa o tenant de outra pessoa nem um inexistente', async () => {
    const victim = await new Person(test).join();
    const attacker = await new Person(test).join();
    const target = await victim.ownTenant();
    const own = await attacker.ownTenant();
    const refused = await activate(attacker, target).expect(403);
    const missing = await activate(attacker, randomUUID()).expect(403);
    expect(missing.body).toEqual(refused.body);
    await activate(attacker, "' OR true --").expect(400);
    await attacker.http.get('/v1/scope').expect(200, { tenantId: own, role: 'OWNER' });
  });

  it('ignora tenantId enviado em consulta, corpo ou cabeçalho', async () => {
    const victim = await new Person(test).join();
    const attacker = await new Person(test).join();
    const target = await victim.ownTenant();
    const own = await attacker.ownTenant();
    const { body } = await attacker.http
      .get('/v1/scope')
      .query({ tenantId: target, activeTenantId: target })
      .set('X-Tenant-Id', target)
      .send({ tenantId: target })
      .expect(200);
    expect(body.tenantId).toBe(own);
  });

  it('não aceita activeTenantId no cadastro nem na entrada', async () => {
    const victim = await new Person(test).join();
    const target = await victim.ownTenant();
    const attacker = await new Person(test).join();
    await attacker.http.post('/v1/auth/sign-in/email').send({
      email: attacker.email,
      password: 'senha-de-teste-1',
      activeTenantId: target,
    });
    const sessions = await test.database.identity.session.findMany({
      where: { userId: await attacker.userId() },
    });
    expect(sessions.map((session) => session.activeTenantId)).not.toContain(target);
    await attacker.http.get('/v1/scope').expect(403);
  });

  it('tenant gravado na sessão sem vínculo não concede acesso', async () => {
    const victim = await new Person(test).join();
    const target = await victim.ownTenant();
    const attacker = await new Person(test).join();
    await attacker.ownTenant();
    await test.database.identity.session.updateMany({
      where: { userId: await attacker.userId() },
      data: { activeTenantId: target },
    });
    await attacker.http.get('/v1/scope').expect(403);
    const { body } = await attacker.http.get('/v1/me').expect(200);
    expect(body.activeTenantId).toBeNull();
  });

  it('outra origem não troca o tenant da sessão', async () => {
    const person = await new Person(test).join();
    const tenantId = await person.ownTenant();
    await activate(person, tenantId).set('Origin', 'https://outro.example').expect(403);
  });
});
