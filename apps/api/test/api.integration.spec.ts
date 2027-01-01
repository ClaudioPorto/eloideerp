import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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

  it('mantém abertas as conexões ociosas do proxy', async () => {
    const response = await request(app.getHttpServer())
      .get('/v1/health/live')
      .set('Connection', 'keep-alive');
    expect(response.headers['keep-alive']).toBe('timeout=600');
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
      '/v1/admin/customers',
      '/v1/admin/customers/{tenantId}',
      '/v1/admin/customers/{tenantId}/license',
      '/v1/admin/customers/{tenantId}/subscription/sync',
      '/v1/admin/plans',
      '/v1/admin/plans/trial',
      '/v1/admin/plans/{planId}',
      '/v1/cnaes',
      '/v1/companies',
      '/v1/companies/lookup',
      '/v1/companies/{companyId}/activities',
      '/v1/companies/{companyId}/activities/lookup',
      '/v1/companies/{companyId}/agreements',
      '/v1/companies/{companyId}/agreements/{agreementId}',
      '/v1/companies/{companyId}/appointments',
      '/v1/companies/{companyId}/appointments/{appointmentId}',
      '/v1/companies/{companyId}/bank-statements',
      '/v1/companies/{companyId}/bank-statements/lines/{lineId}/entry',
      '/v1/companies/{companyId}/bank-statements/lines/{lineId}/ignored',
      '/v1/companies/{companyId}/bank-statements/lines/{lineId}/reopening',
      '/v1/companies/{companyId}/bank-statements/lines/{lineId}/settlement',
      '/v1/companies/{companyId}/bank-statements/lines/{lineId}/transfer',
      '/v1/companies/{companyId}/bank-statements/matches',
      '/v1/companies/{companyId}/bank-statements/{statementId}',
      '/v1/companies/{companyId}/collaborators/{collaboratorId}/commission-payments',
      '/v1/companies/{companyId}/collaborators/{collaboratorId}/commission-payments/{commissionPaymentId}/cancellation',
      '/v1/companies/{companyId}/collaborators/{collaboratorId}/commissions',
      '/v1/companies/{companyId}/collaborators/{collaboratorId}/hourly-rate',
      '/v1/companies/{companyId}/contacts',
      '/v1/companies/{companyId}/contacts/{contactId}',
      '/v1/companies/{companyId}/credit-cards',
      '/v1/companies/{companyId}/credit-cards/{cardId}',
      '/v1/companies/{companyId}/credit-cards/{cardId}/invoice-payments',
      '/v1/companies/{companyId}/credit-cards/{cardId}/invoice-payments/{paymentId}',
      '/v1/companies/{companyId}/credit-cards/{cardId}/invoice-payments/{paymentId}/reversal',
      '/v1/companies/{companyId}/driver-goal',
      '/v1/companies/{companyId}/driver-shifts',
      '/v1/companies/{companyId}/driver-shifts/{shiftId}',
      '/v1/companies/{companyId}/driver-shifts/{shiftId}/cancellation',
      '/v1/companies/{companyId}/driver-shifts/{shiftId}/closing',
      '/v1/companies/{companyId}/driver-shifts/{shiftId}/reopening',
      '/v1/companies/{companyId}/driver-shifts/{shiftId}/trips',
      '/v1/companies/{companyId}/driver-shifts/{shiftId}/trips/{tripId}/cancellation',
      '/v1/companies/{companyId}/features/{feature}',
      '/v1/companies/{companyId}/financial-accounts',
      '/v1/companies/{companyId}/financial-accounts/{accountId}',
      '/v1/companies/{companyId}/financial-cash-flow',
      '/v1/companies/{companyId}/financial-cash-flow/months',
      '/v1/companies/{companyId}/financial-categories',
      '/v1/companies/{companyId}/financial-categories/{categoryId}',
      '/v1/companies/{companyId}/financial-entries',
      '/v1/companies/{companyId}/financial-entries/{entryId}',
      '/v1/companies/{companyId}/financial-entries/{entryId}/reversal',
      '/v1/companies/{companyId}/financial-result',
      '/v1/companies/{companyId}/financial-result/months',
      '/v1/companies/{companyId}/financial-result/period',
      '/v1/companies/{companyId}/financial-search',
      '/v1/companies/{companyId}/financial-titles',
      '/v1/companies/{companyId}/financial-titles/installments',
      '/v1/companies/{companyId}/financial-titles/installments/{planId}/cancellation',
      '/v1/companies/{companyId}/financial-titles/{titleId}',
      '/v1/companies/{companyId}/financial-titles/{titleId}/amount-change',
      '/v1/companies/{companyId}/financial-titles/{titleId}/cancellation',
      '/v1/companies/{companyId}/financial-titles/{titleId}/settlements',
      '/v1/companies/{companyId}/financial-transfers',
      '/v1/companies/{companyId}/financial-transfers/{transferId}/reversal',
      '/v1/companies/{companyId}/gross-revenue',
      '/v1/companies/{companyId}/gross-revenue/categories/{categoryId}',
      '/v1/companies/{companyId}/mei-obligations',
      '/v1/companies/{companyId}/mei-obligations/{obligation}/{period}',
      '/v1/companies/{companyId}/owner-pay',
      '/v1/companies/{companyId}/owner-pay/reserve-uses',
      '/v1/companies/{companyId}/products',
      '/v1/companies/{companyId}/products/{productId}',
      '/v1/companies/{companyId}/products/{productId}/productions',
      '/v1/companies/{companyId}/products/{productId}/productions/{productionId}/reversal',
      '/v1/companies/{companyId}/products/{productId}/recipe',
      '/v1/companies/{companyId}/products/{productId}/stock-movements',
      '/v1/companies/{companyId}/products/{productId}/suppliers/{contactId}',
      '/v1/companies/{companyId}/profiles',
      '/v1/companies/{companyId}/profit-goal',
      '/v1/companies/{companyId}/purchase-invoices',
      '/v1/companies/{companyId}/purchase-invoices/{invoiceId}',
      '/v1/companies/{companyId}/purchase-invoices/{invoiceId}/cancellation',
      '/v1/companies/{companyId}/purchase-orders',
      '/v1/companies/{companyId}/purchase-orders/{orderId}',
      '/v1/companies/{companyId}/purchase-orders/{orderId}/cancellation',
      '/v1/companies/{companyId}/purchase-orders/{orderId}/receipt',
      '/v1/companies/{companyId}/quotes',
      '/v1/companies/{companyId}/quotes/{quoteId}',
      '/v1/companies/{companyId}/quotes/{quoteId}/approval',
      '/v1/companies/{companyId}/quotes/{quoteId}/refusal',
      '/v1/companies/{companyId}/quotes/{quoteId}/reopening',
      '/v1/companies/{companyId}/recurring-titles',
      '/v1/companies/{companyId}/recurring-titles/{recurringTitleId}',
      '/v1/companies/{companyId}/recurring-titles/{recurringTitleId}/end',
      '/v1/companies/{companyId}/stock-movements',
      '/v1/companies/{companyId}/team-costs',
      '/v1/companies/{companyId}/vehicles',
      '/v1/companies/{companyId}/vehicles/{vehicleId}',
      '/v1/companies/{companyId}/vehicles/{vehicleId}/logs',
      '/v1/companies/{companyId}/vehicles/{vehicleId}/logs/{logId}/cancellation',
      '/v1/companies/{companyId}/vehicles/{vehicleId}/parts',
      '/v1/companies/{companyId}/vehicles/{vehicleId}/parts/{partId}',
      '/v1/contract',
      '/v1/data-export',
      '/v1/deletion-request',
      '/v1/health/errors',
      '/v1/health/live',
      '/v1/health/ready',
      '/v1/me',
      '/v1/me/active-tenant',
      '/v1/offers',
      '/v1/salary-charges',
      '/v1/scope',
      '/v1/subscription',
      '/v1/subscription/checkout',
      '/v1/subscription/portal',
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

it('responde 503 quando falta migração no banco', async () => {
  const { app, database } = await startTestApp();
  try {
    vi.spyOn(database, 'isMigrated').mockResolvedValueOnce(false);
    const { body } = await request(app.getHttpServer()).get('/v1/health/ready').expect(503);
    expect(body.message).toBe('Falta aplicar migração no banco de dados');
    // Um banco de antes da migração que dá a permissão recusa a leitura.
    vi.spyOn(database, 'isMigrated').mockRejectedValueOnce(new Error('permission denied'));
    await request(app.getHttpServer()).get('/v1/health/ready').expect(503);
    await request(app.getHttpServer()).get('/v1/health/ready').expect(200);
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
