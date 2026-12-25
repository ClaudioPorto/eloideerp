import { Controller, Get, Logger } from '@nestjs/common';
import supertest from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { Access } from '../src/shared/http/access.ts';
import { JsonLogger } from '../src/shared/logging/json-logger.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

@Access('public')
@Controller('falha')
class FailingController {
  @Get()
  fail(): never {
    throw new Error('dados de maria@exemplo.com');
  }
}

let test: TestApp;
let lines: string[];

beforeAll(async () => {
  test = await startTestApp({ controllers: [FailingController] });
  Logger.overrideLogger(new JsonLogger());
  const write = (chunk: unknown) => {
    lines.push(String(chunk));
    return true;
  };
  vi.spyOn(process.stdout, 'write').mockImplementation(write);
  vi.spyOn(process.stderr, 'write').mockImplementation(write);
});
beforeEach(() => {
  lines = [];
});
afterAll(async () => {
  vi.restoreAllMocks();
  Logger.overrideLogger(false);
  await test.app.close();
});

const records = () => lines.map((line) => JSON.parse(line) as Record<string, unknown>);

/** O registro sai quando a conexão termina, logo depois de o cliente receber a resposta. */
const requestRecord = (requestId: string | undefined) =>
  vi.waitFor(() => {
    const found = records().find(
      (record) => record.requestId === requestId && record.context === 'HTTP',
    );
    if (!found) throw new Error('registro ainda não gravado');
    return found;
  }, 5_000);

it('registra o modelo da rota, sem identificador nem parâmetros', async () => {
  const id = '6f1f7c1e-8f0a-4c52-9a43-0f5b8b7c1a11';
  const { headers } = await supertest(test.app.getHttpServer())
    .get(`/v1/companies/${id}/gross-revenue?year=2026&email=maria@exemplo.com`)
    .expect(401);

  const record = await requestRecord(headers['x-request-id']);
  expect(record).toMatchObject({
    level: 'log',
    message: { event: 'request', method: 'GET', status: 401 },
  });
  expect((record.message as { route: string }).route).toMatch(
    /^\/v1\/companies\/:\w+\/gross-revenue$/,
  );
  expect(lines.join('')).not.toMatch(/maria|2026&|6f1f7c1e/);
});

it('não registra o endereço de uma rota que não existe', async () => {
  const { headers } = await supertest(test.app.getHttpServer()).get('/maria@exemplo.com');
  const record = await requestRecord(headers['x-request-id']);
  expect(record.message).toMatchObject({ status: 404, route: null });
  expect(lines.join('')).not.toContain('maria');
});

it('liga o erro inesperado à requisição, sem a mensagem original', async () => {
  const { headers, body } = await supertest(test.app.getHttpServer()).get('/v1/falha').expect(500);
  const requestId = headers['x-request-id'];

  expect(await requestRecord(requestId)).toMatchObject({
    level: 'error',
    message: { route: '/v1/falha', status: 500 },
  });
  expect(records()).toContainEqual(
    expect.objectContaining({ requestId, message: 'Erro inesperado' }),
  );
  expect(lines.join('') + JSON.stringify(body)).not.toContain('maria');
});

it('guarda o erro do servidor, sem dados da requisição', async () => {
  const http = supertest(test.app.getHttpServer());
  const { headers } = await http.get('/v1/falha?email=maria@exemplo.com').expect(500);
  await http.get('/v1/me').expect(401);
  const requestId = headers['x-request-id'];

  const { count, latest } = await vi.waitFor(async () => {
    const { body } = await http.get('/v1/health/errors').expect(200);
    const errors = body as { count: number; latest: { requestId: string; status: number }[] };
    expect(errors.latest.map((error) => error.requestId)).toContain(requestId);
    return errors;
  }, 5_000);
  expect(count).toBeGreaterThan(0);
  expect(latest.length).toBeLessThanOrEqual(10);
  expect(latest.every(({ status }) => status >= 500)).toBe(true);
  expect(latest.find((error) => error.requestId === requestId)).toEqual({
    requestId,
    method: 'GET',
    route: '/v1/falha',
    status: 500,
    occurredAt: expect.any(String),
  });
});

it('cadastro e entrada não deixam dados pessoais no log', async () => {
  const person = await new Person(test).join();
  const { headers } = await person.http.get('/v1/me').expect(200);
  await requestRecord(headers['x-request-id']);

  const { email, name } = (await person.http.get('/v1/me')).body as { email: string; name: string };
  const log = lines.join('');
  expect(log).toContain('/v1/auth/sign-in/email');
  expect(log).not.toContain(email);
  expect(log).not.toContain(name);
  expect(log).not.toMatch(/token|cookie|password=/i);
});

it('proíbe guardar as respostas em cache', async () => {
  const { headers } = await supertest(test.app.getHttpServer()).get('/v1/me').expect(401);
  expect(headers['cache-control']).toBe('no-store');
});
