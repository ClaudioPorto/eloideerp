import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Authenticator } from './authenticator.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

const PATH = '/v1/auth/passkey';
type Http = Person['http'];

async function register(person: Person, authenticator: Authenticator) {
  const { body } = await person.http.get(`${PATH}/generate-register-options`).expect(200);
  return person.http
    .post(`${PATH}/verify-registration`)
    .send({ name: 'Celular Android', response: authenticator.register(body.challenge) });
}

async function enter(http: Http, authenticator: Authenticator) {
  const { body } = await http.get(`${PATH}/generate-authenticate-options`).expect(200);
  return http
    .post(`${PATH}/verify-authentication`)
    .send({ response: authenticator.signIn(body.challenge) });
}

async function withPasskey() {
  const person = await new Person(test).join();
  const authenticator = new Authenticator(test.config.WEB_ORIGIN);
  expect((await register(person, authenticator)).status).toBe(200);
  return { person, authenticator };
}

const list = async (person: Person) =>
  (await person.http.get(`${PATH}/list-user-passkeys`).expect(200)).body as { id: string }[];

describe('entrada com biometria', () => {
  it('entra em outra sessão sem senha e avisa por e-mail que foi ativada', async () => {
    const { person, authenticator } = await withPasskey();
    await vi.waitFor(() =>
      expect(test.mailer.to(person.email).at(-1)?.subject).toMatch(/biometria ativada/),
    );
    const other = person.device();
    expect((await enter(other, authenticator)).status).toBe(200);
    const { body } = await other.get('/v1/me').expect(200);
    expect(body.email).toBe(person.email);
  });

  it('exige a digital, o rosto ou o PIN para ativar e para entrar', async () => {
    const { person } = await withPasskey();
    const { body } = await person.http.get(`${PATH}/generate-register-options`).expect(200);
    expect(body.authenticatorSelection).toMatchObject({
      authenticatorAttachment: 'platform',
      userVerification: 'required',
    });
    const careless = new Authenticator(test.config.WEB_ORIGIN, false);
    expect((await register(person, careless)).status).toBe(400);

    await test.database.identity.passkey.updateMany({
      where: { userId: await person.userId() },
      data: { credentialID: careless.id.toString('base64url') },
    });
    expect((await enter(person.device(), careless)).status).toBe(400);
  });

  it('recusa aparelho desconhecido, outro site e desafio repetido', async () => {
    const { person, authenticator } = await withPasskey();
    const stranger = await enter(person.device(), new Authenticator(test.config.WEB_ORIGIN));
    expect(stranger.status).toBe(401);
    expect(stranger.body.code).toBe('PASSKEY_NOT_FOUND');
    expect((await register(person, new Authenticator('https://outro.example'))).status).toBe(400);

    const http = person.device();
    const { body } = await http.get(`${PATH}/generate-authenticate-options`).expect(200);
    const response = authenticator.signIn(body.challenge);
    await http.post(`${PATH}/verify-authentication`).send({ response }).expect(200);
    await http.post(`${PATH}/verify-authentication`).send({ response }).expect(400);
  });

  it('só ativa logo depois de entrar', async () => {
    const person = await new Person(test).join();
    await test.database.identity.session.updateMany({
      where: { userId: await person.userId() },
      data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });
    const { body } = await person.http.get(`${PATH}/generate-register-options`).expect(403);
    expect(body.code).toBe('SESSION_NOT_FRESH');
  });

  it('remover o aparelho impede a entrada, e só o dono remove', async () => {
    const { person, authenticator } = await withPasskey();
    const other = await new Person(test).join();
    const [passkey] = await list(person);
    expect(await list(other)).toEqual([]);
    await other.http.post(`${PATH}/delete-passkey`).send({ id: passkey!.id }).expect(401);
    expect(await list(person)).toHaveLength(1);

    await person.http.post(`${PATH}/delete-passkey`).send({ id: passkey!.id }).expect(200);
    expect((await enter(person.device(), authenticator)).status).toBe(401);
  });

  it('redefinir a senha remove os aparelhos', async () => {
    const { person, authenticator } = await withPasskey();
    await person.http
      .post('/v1/auth/request-password-reset')
      .send({ email: person.email })
      .expect(200);
    const token = await person.mailToken('/redefinir-senha');
    await person.http
      .post('/v1/auth/reset-password')
      .send({ token, newPassword: 'nova-senha-segura' })
      .expect(200);
    expect((await enter(person.device(), authenticator)).status).toBe(401);
  });

  it('a cópia dos dados mostra o aparelho, sem a chave', async () => {
    const { person, authenticator } = await withPasskey();
    const { body, text } = await person.http.post('/v1/data-export').expect(200);
    expect(body.account.passkeys).toEqual([
      { name: 'Celular Android', createdAt: expect.any(String) },
    ]);
    expect(text).not.toContain(authenticator.id.toString('base64url'));
  });
});

describe('lembrar de mim', () => {
  const signIn = async (rememberMe: boolean) => {
    const person = await new Person(test).join();
    const { email } = person;
    const { headers } = await person
      .device()
      .post('/v1/auth/sign-in/email')
      .send({ email, password: 'senha-de-teste-1', rememberMe })
      .expect(200);
    const session = await test.database.identity.session.findFirstOrThrow({
      where: { userId: await person.userId() },
      orderBy: { createdAt: 'desc' },
    });
    const hours = (session.expiresAt.getTime() - Date.now()) / 3_600_000;
    return { cookie: String(headers['set-cookie']), hours: Math.round(hours) };
  };

  it('marcado, a sessão dura sete dias', async () => {
    const { cookie, hours } = await signIn(true);
    expect(cookie).toMatch(/session_token=[^,]*Max-Age=604800/);
    expect(hours).toBe(7 * 24);
  });

  it('desmarcado, o cookie some ao fechar o navegador e a sessão dura um dia', async () => {
    const { cookie, hours } = await signIn(false);
    expect(cookie).not.toMatch(/session_token=[^,]*(Max-Age|Expires)/i);
    expect(hours).toBe(24);
  });
});
