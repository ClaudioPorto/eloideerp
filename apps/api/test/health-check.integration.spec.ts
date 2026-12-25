import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import { findProblems } from '../scripts/lib/health-check.ts';

type Reply = [status: number, body: string];

const HEALTHY: Record<string, Reply> = {
  '/': [200, '<title>EloideERP</title>'],
  '/entrar': [200, '<title>Entrar | EloideERP</title>'],
  '/api/v1/health/ready': [200, '{"status":"ok"}'],
  '/api/v1/health/errors': [200, '{"count":0,"latest":[]}'],
};

let server: Server | undefined;
afterEach(() => server?.close());

/** Um site de mentira. A lista de respostas de um endereço é usada na ordem; a última repete. */
async function site(changes: Record<string, Reply[]> = {}): Promise<string> {
  server = createServer((request, response) => {
    const path = request.url!;
    const queue = changes[path];
    const [status, body] = (queue && queue.length > 1 ? queue.shift() : queue?.[0]) ??
      HEALTHY[path] ?? [404, ''];
    response.writeHead(status).end(body);
  });
  await new Promise<void>((resolve) => server!.listen(0, resolve));
  return `http://localhost:${(server.address() as AddressInfo).port}`;
}

const check = (origin: string) => findProblems(origin, { attempts: 2, delayMs: 1 });

it('não acusa nada quando tudo funciona', async () => {
  expect(await check(await site())).toEqual([]);
});

it('diz o motivo que a API informou', async () => {
  const origin = await site({
    '/api/v1/health/ready': [[503, '{"message":"Falta aplicar migração no banco de dados"}']],
  });
  expect(await check(origin)).toEqual([
    '- **API e banco:** respondeu 503: Falta aplicar migração no banco de dados',
  ]);
});

it('lista os erros recentes, com o identificador para achar no log', async () => {
  const error = {
    occurredAt: '2026-12-25T12:00:00.000Z',
    method: 'POST',
    route: '/v1/companies',
    status: 500,
    requestId: '6f1f7c1e-8f0a-4c52-9a43-0f5b8b7c1a11',
  };
  const origin = await site({
    '/api/v1/health/errors': [[200, JSON.stringify({ count: 1, latest: [error] })]],
  });
  const [problem] = await check(origin);
  expect(problem).toContain('**Erros na última hora:** 1');
  expect(problem).toContain('POST /v1/companies (6f1f7c1e-8f0a-4c52-9a43-0f5b8b7c1a11)');
});

it('ignora uma falha que passa na segunda tentativa', async () => {
  const origin = await site({
    '/': [
      [500, ''],
      [200, 'EloideERP'],
    ],
  });
  expect(await check(origin)).toEqual([]);
});

it('acusa página trocada e site fora do ar', async () => {
  expect(await check(await site({ '/entrar': [[200, 'Página de outro sistema']] }))).toEqual([
    '- **Página de entrada:** mostrou outra página',
  ]);
  const problems = await check('http://localhost:1');
  expect(problems).toHaveLength(4);
  expect(problems[0]).toContain('não respondeu');
});
