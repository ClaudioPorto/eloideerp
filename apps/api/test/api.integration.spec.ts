import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './test-app.ts';
import { testConfig } from './test-config.ts';

async function start(overrides = {}): Promise<NestExpressApplication> {
  return (await startTestApp({ config: overrides })).app;
}

describe('API', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await start();
  });
  afterAll(() => app.close());

  it.each(['/v1/health/live', '/v1/health/ready'])('GET %s responde ok', async (path) => {
    const response = await request(app.getHttpServer()).get(path).expect(200, { status: 'ok' });
    expect(response.headers).not.toHaveProperty('x-powered-by');
  });

  it('libera CORS só para a origem da web', async () => {
    const response = await request(app.getHttpServer())
      .get('/v1/health/live')
      .set('Origin', 'https://outro.example');
    expect(response.headers['access-control-allow-origin']).toBe(testConfig().WEB_ORIGIN);
  });

  it('publica o contrato OpenAPI fora de produção', async () => {
    const { body } = await request(app.getHttpServer()).get('/docs-json').expect(200);
    expect(Object.keys(body.paths).sort()).toEqual([
      '/v1/companies',
      '/v1/companies/{companyId}/financial-accounts',
      '/v1/companies/{companyId}/financial-accounts/{accountId}',
      '/v1/companies/{companyId}/financial-cash-flow',
      '/v1/companies/{companyId}/financial-categories',
      '/v1/companies/{companyId}/financial-categories/{categoryId}',
      '/v1/companies/{companyId}/financial-entries',
      '/v1/companies/{companyId}/financial-entries/{entryId}/reversal',
      '/v1/companies/{companyId}/financial-result',
      '/v1/companies/{companyId}/financial-titles',
      '/v1/companies/{companyId}/financial-titles/{titleId}/cancellation',
      '/v1/companies/{companyId}/financial-titles/{titleId}/settlements',
      '/v1/companies/{companyId}/gross-revenue',
      '/v1/companies/{companyId}/gross-revenue/categories/{categoryId}',
      '/v1/companies/{companyId}/mei-obligations',
      '/v1/companies/{companyId}/mei-obligations/{obligation}/{period}',
      '/v1/companies/{companyId}/profiles',
      '/v1/contract',
      '/v1/data-export',
      '/v1/deletion-request',
      '/v1/health/live',
      '/v1/health/ready',
      '/v1/me',
      '/v1/me/active-tenant',
      '/v1/scope',
    ]);
  });
});

it('responde 503 sem expor detalhes quando o banco está fora do ar', async () => {
  const app = await start({ DATABASE_URL: 'postgresql://u:segredo@127.0.0.1:1/x' });
  try {
    await request(app.getHttpServer()).get('/v1/health/live').expect(200);
    const response = await request(app.getHttpServer()).get('/v1/health/ready').expect(503);
    expect(response.text).not.toMatch(/segredo|127\.0\.0\.1/);
  } finally {
    await app.close();
  }
});

it('não publica o contrato OpenAPI em produção', async () => {
  const app = await start({ NODE_ENV: 'production' });
  try {
    await request(app.getHttpServer()).get('/docs-json').expect(404);
  } finally {
    await app.close();
  }
});
