import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PASSWORD, Person } from './person.ts';
import { ACCOUNT_RULE } from '../src/modules/identity/sign-in-limit.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

describe('cadastro e entrada', () => {
  it('só entra depois de confirmar o e-mail', async () => {
    const person = new Person(test);
    const signUp = await person.signUp().expect(200);
    expect(signUp.headers).not.toHaveProperty('set-cookie');

    const refused = await person.signIn().expect(403);
    expect(refused.body.code).toBe('EMAIL_NOT_VERIFIED');
    await person.http.get('/v1/me').expect(401);

    const token = await person.mailToken('/confirmar-email');
    await person.http.get('/v1/auth/verify-email').query({ token }).expect(200);
    await person.signIn().expect(200);
    const { body } = await person.http.get('/v1/me').expect(200);
    expect(body).toEqual({
      name: person.name,
      email: person.email,
      memberships: [],
      activeTenantId: null,
      isPlatformAdmin: false,
    });
  });

  it('protege o cookie da sessão', async () => {
    const person = await new Person(test).join();
    const { headers } = await person.signIn().expect(200);
    const cookie = String(headers['set-cookie']);
    expect(cookie).toMatch(/^eloide\.session_token=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it('marca o cookie como Secure quando a web usa HTTPS', async () => {
    const secure = await startTestApp({ config: { WEB_ORIGIN: 'https://app.example' } });
    try {
      const person = await new Person(secure).join();
      const { headers } = await person.signIn().expect(200);
      expect(String(headers['set-cookie'])).toMatch(/^__Secure-eloide\.session_token=.*; Secure/i);
    } finally {
      await secure.app.close();
    }
  });

  it('não guarda a senha em texto', async () => {
    const person = await new Person(test).join();
    const accounts = await test.database.identity.account.findMany({
      where: { userId: await person.userId() },
    });
    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.password).toBeTruthy();
    expect(JSON.stringify(accounts)).not.toContain(PASSWORD);
  });

  it('recusa senha curta', async () => {
    const { body } = await new Person(test).signUp('curta').expect(400);
    expect(body.code).toBe('PASSWORD_TOO_SHORT');
  });
});

describe('sigilo sobre contas existentes', () => {
  const shape = (body: { user: object }) => ({ ...body, user: Object.keys(body.user).sort() });

  it('o cadastro responde igual e avisa o dono por e-mail', async () => {
    const person = await new Person(test).join();
    const fresh = await new Person(test).signUp().expect(200);
    const repeated = await person.signUp('outra-senha-qualquer').expect(200);
    expect(shape(repeated.body)).toEqual(shape(fresh.body));
    await vi.waitFor(() =>
      expect(test.mailer.to(person.email).at(-1)?.subject).toMatch(/já tem uma conta/),
    );
    await person.device().get('/v1/me').expect(401);
    await person.signIn('outra-senha-qualquer').expect(401);
  });

  it('a entrada responde igual para senha errada e conta inexistente', async () => {
    const person = await new Person(test).join();
    const wrong = await person.signIn('senha-errada-123').expect(401);
    const missing = await new Person(test).signIn().expect(401);
    expect(missing.body).toEqual(wrong.body);
  });

  it('a recuperação responde igual e só envia e-mail para quem tem conta', async () => {
    const person = await new Person(test).join();
    const stranger = new Person(test);
    const ask = (who: Person) =>
      who.http.post('/v1/auth/request-password-reset').send({ email: who.email }).expect(200);
    const missing = await ask(stranger);
    expect(missing.body).toEqual((await ask(person)).body);
    await person.mailToken('/redefinir-senha');
    expect(test.mailer.to(stranger.email)).toEqual([]);
  });
});

describe('saída e revogação', () => {
  it('sair invalida a sessão no servidor', async () => {
    const person = await new Person(test).join();
    const { headers } = await person.signIn().expect(200);
    const cookie = String(headers['set-cookie']).split(';')[0]!;
    const withCookie = () => person.device().get('/v1/me').set('Cookie', cookie);
    await withCookie().expect(200);
    await person.http.post('/v1/auth/sign-out').expect(200);
    await withCookie().expect(401);
  });

  it('sair de todos os aparelhos encerra as outras sessões na hora', async () => {
    const person = await new Person(test).join();
    const other = person.device();
    await person.signIn(PASSWORD, other).expect(200);
    await other.get('/v1/me').expect(200);
    await person.http.post('/v1/auth/revoke-sessions').expect(200);
    await other.get('/v1/me').expect(401);
    await person.http.get('/v1/me').expect(401);
  });

  it('recusa sessão vencida e cookie adulterado', async () => {
    const person = await new Person(test).join();
    await person
      .device()
      .get('/v1/me')
      .set('Cookie', 'eloide.session_token=inventado.assinatura')
      .expect(401);
    await test.database.identity.session.updateMany({
      where: { userId: await person.userId() },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await person.http.get('/v1/me').expect(401);
  });
});

describe('recuperação de senha', () => {
  it('troca a senha, encerra as sessões e aceita o link uma única vez', async () => {
    const person = await new Person(test).join();
    await person.http
      .post('/v1/auth/request-password-reset')
      .send({ email: person.email })
      .expect(200);
    const token = await person.mailToken('/redefinir-senha');
    const stored = await test.database.identity.verification.findMany({
      where: { value: await person.userId() },
    });
    expect(stored).toHaveLength(1);
    expect(JSON.stringify(stored)).not.toContain(token);

    const reset = (newPassword: string) =>
      person.device().post('/v1/auth/reset-password').send({ token, newPassword });
    await reset('nova-senha-segura').expect(200);
    await person.http.get('/v1/me').expect(401);
    await person.signIn(PASSWORD).expect(401);
    await person.signIn('nova-senha-segura').expect(200);
    expect((await reset('terceira-senha-1').expect(400)).body.code).toBe('INVALID_TOKEN');
  });

  it('recusa link vencido', async () => {
    const person = await new Person(test).join();
    await person.http
      .post('/v1/auth/request-password-reset')
      .send({ email: person.email })
      .expect(200);
    const token = await person.mailToken('/redefinir-senha');
    await test.database.identity.verification.updateMany({
      where: { value: await person.userId() },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await person.http
      .post('/v1/auth/reset-password')
      .send({ token, newPassword: 'nova-senha-segura' })
      .expect(400);
  });
});

describe('proteções', () => {
  it('limita tentativas por IP, mesmo que o cliente invente o cabeçalho interno', async () => {
    const person = new Person(test);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      const { status } = await person
        .signIn('senha-errada-123')
        .set('X-Eloide-Client-Ip', `1.1.1.${i}`);
      statuses.push(status);
    }
    expect(statuses).toEqual([...Array<number>(10).fill(401), 429]);
  });

  describe('limite por conta', () => {
    /** Uma tentativa por IP, para que só o limite da conta possa barrar. */
    const attempt = (email: string, password: string) =>
      new Person(test).http.post('/v1/auth/sign-in/email').send({ email, password });
    const guess = async (email: string, times: number) => {
      const responses = await Promise.all(
        Array.from({ length: times }, () => attempt(email, 'senha-errada-123')),
      );
      return responses.map(({ status }) => status).sort();
    };
    const blocked = [...Array<number>(ACCOUNT_RULE.max).fill(401), 429, 429];

    it('freia tentativas vindas de vários IPs, até com a senha certa', async () => {
      const person = await new Person(test).join();
      expect(await guess(person.email, ACCOUNT_RULE.max + 2)).toEqual(blocked);
      const { body } = await attempt(person.email.toUpperCase(), PASSWORD).expect(429);
      expect(body.code).toBe('ACCOUNT_RATE_LIMITED');
      // Quem já entrou continua usando o sistema.
      await person.http.get('/v1/me').expect(200);
    });

    it('responde igual para e-mail sem cadastro', async () => {
      const { email } = new Person(test);
      expect(await guess(email, ACCOUNT_RULE.max + 2)).toEqual(blocked);
      const { body } = await attempt(email, PASSWORD).expect(429);
      expect(body.code).toBe('ACCOUNT_RATE_LIMITED');
    });

    it('volta a aceitar depois do prazo', async () => {
      const person = await new Person(test).join();
      await guess(person.email, ACCOUNT_RULE.max);
      await attempt(person.email, PASSWORD).expect(429);
      const now = Date.now();
      vi.spyOn(Date, 'now').mockImplementation(() => now + ACCOUNT_RULE.window * 1000);
      try {
        await attempt(person.email, PASSWORD).expect(200);
      } finally {
        vi.restoreAllMocks();
      }
    });

    it('entrar zera a contagem', async () => {
      const person = await new Person(test).join();
      await guess(person.email, ACCOUNT_RULE.max - 1);
      await attempt(person.email, PASSWORD).expect(200);
      expect(await guess(person.email, ACCOUNT_RULE.max)).not.toContain(429);
    });

    it('redefinir a senha libera a conta', async () => {
      const person = await new Person(test).join();
      await guess(person.email, ACCOUNT_RULE.max);
      await person.http
        .post('/v1/auth/request-password-reset')
        .send({ email: person.email })
        .expect(200);
      const token = await person.mailToken('/redefinir-senha');
      const newPassword = 'outra-senha-segura';
      await person.http.post('/v1/auth/reset-password').send({ token, newPassword }).expect(200);
      await attempt(person.email, newPassword).expect(200);
    });

    it('não guarda o e-mail legível', async () => {
      const { email } = new Person(test);
      await attempt(email, 'senha-errada-123').expect(401);
      const rows = await test.database.identity.rateLimit.findMany({
        where: { key: { contains: email } },
      });
      expect(rows).toEqual([]);
    });
  });

  it('recusa chamada de outra origem', async () => {
    const person = await new Person(test).join();
    await person.http.post('/v1/auth/sign-out').set('Origin', 'https://outro.example').expect(403);
    await person.http.get('/v1/me').expect(200);
  });

  it.each(['get-session', 'list-sessions', 'update-user', 'change-password', 'delete-user'])(
    'não publica a rota %s da biblioteca',
    async (path) => {
      await new Person(test).http.post(`/v1/auth/${path}`).expect(404);
      await new Person(test).http.get(`/v1/auth/${path}`).expect(404);
    },
  );
});
