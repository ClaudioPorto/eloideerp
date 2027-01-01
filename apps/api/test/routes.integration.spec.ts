import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { todayInBrazil } from '../src/shared/time/civil-date.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

/** Rotas abertas de propósito. Qualquer outra precisa recusar quem não tem sessão. */
const PUBLIC = [
  'GET /v1/auth/passkey/generate-authenticate-options',
  'POST /v1/auth/passkey/verify-authentication',
  'GET /v1/auth/verify-email',
  'POST /v1/auth/request-password-reset',
  'POST /v1/auth/reset-password',
  'POST /v1/auth/send-verification-email',
  'POST /v1/auth/sign-in/email',
  'POST /v1/auth/sign-out',
  'POST /v1/auth/sign-up/email',
  'GET /v1/health/errors',
  'GET /v1/health/live',
  'GET /v1/health/ready',
  // Exige a assinatura do Stripe no lugar da sessão.
  // A página de planos do site, sem dados de cliente algum.
  'GET /v1/offers',
  'POST /v1/stripe-notices',
];

/** Rotas de quem administra o EloideERP, que não dependem de um cliente. */
const ADMIN = '/v1/admin/';

/** Conferem o corpo antes da sessão; com um corpo válido, também a exigem. */
const BODY_FIRST: Record<string, object> = {
  'POST /v1/auth/passkey/delete-passkey': { id: randomUUID() },
  'POST /v1/auth/passkey/verify-registration': { response: {} },
};

/**
 * Como chamar cada rota que recebe um identificador. Uma rota nova com parâmetro faz o teste
 * falhar até ganhar um pedido aqui.
 */
const REQUESTS: Record<string, (target: Target) => { path: string; body?: object }> = {
  'GET /v1/companies/:companyId/profiles': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/profiles`,
  }),
  'POST /v1/companies/:companyId/profiles': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/profiles`,
    body: {
      validFrom: '2025-01-01',
      legalNature: '213-5',
      framework: 'ME',
      size: 'ME',
      taxRegime: 'SIMPLES_NACIONAL',
    },
  }),
  'PUT /v1/companies/:companyId/activities': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/activities`,
    body: { codes: ['9602501'] },
  }),
  'POST /v1/companies/:companyId/activities/lookup': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/activities/lookup`,
  }),
  'PUT /v1/companies/:companyId/features/:feature': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/features/VEHICLES`,
    body: { enabled: false },
  }),
  'GET /v1/companies/:companyId/financial-accounts': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/financial-accounts`,
  }),
  'POST /v1/companies/:companyId/financial-accounts': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/financial-accounts`,
    body: { name: 'Banco', kind: 'CHECKING', openingBalance: '0', openingDate: '2025-01-01' },
  }),
  'PATCH /v1/companies/:companyId/financial-accounts/:accountId': ({ companyId, accountId }) => ({
    path: `/v1/companies/${companyId}/financial-accounts/${accountId}`,
    body: { archived: true },
  }),
  'GET /v1/companies/:companyId/financial-categories': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/financial-categories`,
  }),
  'POST /v1/companies/:companyId/financial-categories': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/financial-categories`,
    body: { name: 'Aluguel', kind: 'EXPENSE' },
  }),
  'PATCH /v1/companies/:companyId/financial-categories/:categoryId': ({
    companyId,
    categoryId,
  }) => ({
    path: `/v1/companies/${companyId}/financial-categories/${categoryId}`,
    body: { archived: true },
  }),
  'GET /v1/companies/:companyId/financial-entries': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/financial-entries?month=2025-01`,
  }),
  'POST /v1/companies/:companyId/financial-entries': ({ companyId, accountId, categoryId }) => ({
    path: `/v1/companies/${companyId}/financial-entries`,
    body: {
      id: randomUUID(),
      accountId,
      categoryId,
      amount: '10',
      description: 'Venda',
      competenceDate: '2025-01-10',
      paymentDate: '2025-01-10',
    },
  }),
  'POST /v1/companies/:companyId/financial-entries/:entryId/reversal': ({
    companyId,
    entryId,
  }) => ({
    path: `/v1/companies/${companyId}/financial-entries/${entryId}/reversal`,
    body: { reason: 'Valor errado' },
  }),
  'GET /v1/companies/:companyId/financial-cash-flow': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/financial-cash-flow?month=2025-01`,
  }),
  'GET /v1/companies/:companyId/financial-cash-flow/months': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/financial-cash-flow/months?from=2025-01&to=2025-02`,
  }),
  'GET /v1/companies/:companyId/financial-search': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/financial-search?text=aluguel`,
  }),
  'GET /v1/companies/:companyId/financial-result': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/financial-result?month=2025-01`,
  }),
  'GET /v1/companies/:companyId/financial-result/months': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/financial-result/months?from=2025-01&to=2025-02`,
  }),
  'GET /v1/companies/:companyId/financial-result/period': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/financial-result/period?from=2025-01&to=2025-02`,
  }),
  'GET /v1/companies/:companyId/stock-movements': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/stock-movements?month=2025-01`,
  }),
  'GET /v1/companies/:companyId/credit-cards': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/credit-cards`,
  }),
  'POST /v1/companies/:companyId/credit-cards': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/credit-cards`,
    body: { name: 'Outro cartão', closingDay: 1, dueDay: 10 },
  }),
  'PATCH /v1/companies/:companyId/credit-cards/:cardId': ({ companyId, cardId }) => ({
    path: `/v1/companies/${companyId}/credit-cards/${cardId}`,
    body: { archived: true },
  }),
  'POST /v1/companies/:companyId/credit-cards/:cardId/invoice-payments': ({
    companyId,
    cardId,
    accountId,
  }) => ({
    path: `/v1/companies/${companyId}/credit-cards/${cardId}/invoice-payments`,
    body: {
      id: randomUUID(),
      dueDate: '2025-03-05',
      accountId,
      amount: '100',
      paymentDate: '2025-02-05',
    },
  }),
  'POST /v1/companies/:companyId/credit-cards/:cardId/invoice-payments/:paymentId/reversal': ({
    companyId,
    cardId,
    paymentId,
  }) => ({
    path: `/v1/companies/${companyId}/credit-cards/${cardId}/invoice-payments/${paymentId}/reversal`,
    body: { reason: 'Teste' },
  }),
  'GET /v1/companies/:companyId/contacts': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/contacts`,
  }),
  'POST /v1/companies/:companyId/contacts': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/contacts`,
    body: { name: 'Fornecedor Fictício' },
  }),
  'PATCH /v1/companies/:companyId/contacts/:contactId': ({ companyId, contactId }) => ({
    path: `/v1/companies/${companyId}/contacts/${contactId}`,
    body: { archived: true },
  }),
  'GET /v1/companies/:companyId/financial-titles': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/financial-titles`,
  }),
  'POST /v1/companies/:companyId/financial-titles': ({ companyId, categoryId }) => ({
    path: `/v1/companies/${companyId}/financial-titles`,
    body: {
      id: randomUUID(),
      categoryId,
      amount: '10',
      description: 'Encomenda',
      competenceDate: '2025-01-10',
      dueDate: '2025-02-10',
    },
  }),
  'POST /v1/companies/:companyId/financial-titles/:titleId/settlements': ({
    companyId,
    accountId,
    titleId,
  }) => ({
    path: `/v1/companies/${companyId}/financial-titles/${titleId}/settlements`,
    body: { id: randomUUID(), accountId, amount: '10', paymentDate: '2025-01-20' },
  }),
  'POST /v1/companies/:companyId/financial-titles/:titleId/amount-change': ({
    companyId,
    titleId,
  }) => ({
    path: `/v1/companies/${companyId}/financial-titles/${titleId}/amount-change`,
    body: { id: randomUUID(), amount: '90' },
  }),
  'PATCH /v1/companies/:companyId/financial-titles/:titleId': ({
    companyId,
    titleId,
    categoryId,
  }) => ({
    path: `/v1/companies/${companyId}/financial-titles/${titleId}`,
    body: { categoryId, contactId: null },
  }),
  'PATCH /v1/companies/:companyId/financial-entries/:entryId': ({
    companyId,
    entryId,
    accountId,
    categoryId,
  }) => ({
    path: `/v1/companies/${companyId}/financial-entries/${entryId}`,
    body: { accountId, categoryId, contactId: null },
  }),
  'PATCH /v1/companies/:companyId/credit-cards/:cardId/invoice-payments/:paymentId': ({
    companyId,
    cardId,
    paymentId,
    accountId,
  }) => ({
    path: `/v1/companies/${companyId}/credit-cards/${cardId}/invoice-payments/${paymentId}`,
    body: { accountId },
  }),
  'GET /v1/companies/:companyId/products': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/products`,
  }),
  'POST /v1/companies/:companyId/products': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/products`,
    body: { kind: 'SERVICE', name: 'Entrega' },
  }),
  'PATCH /v1/companies/:companyId/products/:productId': ({ companyId, productId }) => ({
    path: `/v1/companies/${companyId}/products/${productId}`,
    body: { archived: true },
  }),
  'GET /v1/companies/:companyId/products/:productId': ({ companyId, productId }) => ({
    path: `/v1/companies/${companyId}/products/${productId}`,
  }),
  'PUT /v1/companies/:companyId/products/:productId/recipe': ({
    companyId,
    productId,
    ingredientId,
  }) => ({
    path: `/v1/companies/${companyId}/products/${productId}/recipe`,
    body: { yield: '1', items: [{ productId: ingredientId, quantity: '1' }] },
  }),
  'DELETE /v1/companies/:companyId/products/:productId/recipe': ({ companyId, productId }) => ({
    path: `/v1/companies/${companyId}/products/${productId}/recipe`,
  }),
  'PUT /v1/companies/:companyId/products/:productId/suppliers/:contactId': ({
    companyId,
    productId,
    contactId,
  }) => ({
    path: `/v1/companies/${companyId}/products/${productId}/suppliers/${contactId}`,
    body: { price: '5' },
  }),
  'DELETE /v1/companies/:companyId/products/:productId/suppliers/:contactId': ({
    companyId,
    productId,
    contactId,
  }) => ({
    path: `/v1/companies/${companyId}/products/${productId}/suppliers/${contactId}`,
  }),
  'GET /v1/companies/:companyId/products/:productId/stock-movements': ({
    companyId,
    productId,
  }) => ({
    path: `/v1/companies/${companyId}/products/${productId}/stock-movements`,
  }),
  'POST /v1/companies/:companyId/products/:productId/stock-movements': ({
    companyId,
    productId,
  }) => ({
    path: `/v1/companies/${companyId}/products/${productId}/stock-movements`,
    body: { id: randomUUID(), kind: 'ENTRY', quantity: '1' },
  }),
  'POST /v1/companies/:companyId/products/:productId/productions': ({ companyId, productId }) => ({
    path: `/v1/companies/${companyId}/products/${productId}/productions`,
    body: { id: randomUUID(), quantity: '1' },
  }),
  'POST /v1/companies/:companyId/products/:productId/productions/:productionId/reversal': ({
    companyId,
    productId,
    productionId,
  }) => ({
    path: `/v1/companies/${companyId}/products/${productId}/productions/${productionId}/reversal`,
  }),
  'GET /v1/companies/:companyId/purchase-invoices': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/purchase-invoices`,
  }),
  'POST /v1/companies/:companyId/purchase-invoices': ({ companyId, contactId, productId }) => ({
    path: `/v1/companies/${companyId}/purchase-invoices`,
    body: {
      id: randomUUID(),
      source: 'MANUAL',
      issueDate: '2025-01-10',
      total: '10',
      supplier: { id: contactId },
      items: [
        {
          description: 'Item fictício',
          quantity: '1',
          unitsEach: '1',
          total: '10',
          product: { id: productId },
        },
      ],
    },
  }),
  'GET /v1/companies/:companyId/purchase-invoices/:invoiceId': ({ companyId, invoiceId }) => ({
    path: `/v1/companies/${companyId}/purchase-invoices/${invoiceId}`,
  }),
  'POST /v1/companies/:companyId/purchase-invoices/:invoiceId/cancellation': ({
    companyId,
    invoiceId,
  }) => ({
    path: `/v1/companies/${companyId}/purchase-invoices/${invoiceId}/cancellation`,
  }),
  'GET /v1/companies/:companyId/purchase-orders': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/purchase-orders`,
  }),
  'POST /v1/companies/:companyId/purchase-orders': ({ companyId, productId }) => ({
    path: `/v1/companies/${companyId}/purchase-orders`,
    body: { id: randomUUID(), items: [{ productId, quantity: '1' }] },
  }),
  'GET /v1/companies/:companyId/purchase-orders/:orderId': ({ companyId, orderId }) => ({
    path: `/v1/companies/${companyId}/purchase-orders/${orderId}`,
  }),
  'POST /v1/companies/:companyId/purchase-orders/:orderId/receipt': ({
    companyId,
    orderId,
    ingredientId,
  }) => ({
    path: `/v1/companies/${companyId}/purchase-orders/${orderId}/receipt`,
    body: { items: [{ productId: ingredientId, quantity: '1' }] },
  }),
  'POST /v1/companies/:companyId/purchase-orders/:orderId/cancellation': ({
    companyId,
    orderId,
  }) => ({
    path: `/v1/companies/${companyId}/purchase-orders/${orderId}/cancellation`,
  }),
  'GET /v1/companies/:companyId/quotes': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/quotes`,
  }),
  'POST /v1/companies/:companyId/quotes': ({ companyId, contactId }) => ({
    path: `/v1/companies/${companyId}/quotes`,
    body: { id: randomUUID(), ...quoteBody(contactId) },
  }),
  'GET /v1/companies/:companyId/quotes/:quoteId': ({ companyId, quoteId }) => ({
    path: `/v1/companies/${companyId}/quotes/${quoteId}`,
  }),
  'PUT /v1/companies/:companyId/quotes/:quoteId': ({ companyId, quoteId, contactId }) => ({
    path: `/v1/companies/${companyId}/quotes/${quoteId}`,
    body: quoteBody(contactId),
  }),
  'POST /v1/companies/:companyId/quotes/:quoteId/refusal': ({ companyId, quoteId }) => ({
    path: `/v1/companies/${companyId}/quotes/${quoteId}/refusal`,
  }),
  'POST /v1/companies/:companyId/quotes/:quoteId/reopening': ({ companyId, quoteId }) => ({
    path: `/v1/companies/${companyId}/quotes/${quoteId}/reopening`,
  }),
  'POST /v1/companies/:companyId/quotes/:quoteId/approval': ({
    companyId,
    quoteId,
    categoryId,
    accountId,
  }) => ({
    path: `/v1/companies/${companyId}/quotes/${quoteId}/approval`,
    body: {
      id: randomUUID(),
      categoryId,
      saleDate: '2025-02-01',
      payment: { when: 'NOW', accountId },
    },
  }),
  'GET /v1/companies/:companyId/appointments': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/appointments?from=2025-01-01&to=2025-01-31`,
  }),
  'POST /v1/companies/:companyId/appointments': ({ companyId, contactId }) => ({
    path: `/v1/companies/${companyId}/appointments`,
    body: {
      ...{ id: randomUUID(), contactId, title: 'Visita' },
      ...{ date: '2025-01-15', start: '09:00', end: '10:00' },
    },
  }),
  'PATCH /v1/companies/:companyId/appointments/:appointmentId': ({ companyId, appointmentId }) => ({
    path: `/v1/companies/${companyId}/appointments/${appointmentId}`,
    body: { status: 'CONFIRMED' },
  }),
  'GET /v1/companies/:companyId/collaborators/:collaboratorId/commissions': ({
    companyId,
    collaboratorId,
  }) => ({ path: `/v1/companies/${companyId}/collaborators/${collaboratorId}/commissions` }),
  'POST /v1/companies/:companyId/collaborators/:collaboratorId/commission-payments': ({
    companyId,
    collaboratorId,
    serviceId,
    expenseCategoryId,
    accountId,
  }) => ({
    path: `/v1/companies/${companyId}/collaborators/${collaboratorId}/commission-payments`,
    body: {
      ...{ id: randomUUID(), appointmentIds: [serviceId] },
      expense: {
        ...{ id: randomUUID(), categoryId: expenseCategoryId, amount: '40' },
        ...{ purchaseDate: '2025-01-17', payment: { when: 'NOW', accountId } },
      },
    },
  }),
  'POST /v1/companies/:companyId/collaborators/:collaboratorId/commission-payments/:commissionPaymentId/cancellation':
    ({ companyId, collaboratorId, commissionPaymentId }) => ({
      path: `/v1/companies/${companyId}/collaborators/${collaboratorId}/commission-payments/${commissionPaymentId}/cancellation`,
    }),
  'GET /v1/companies/:companyId/collaborators/:collaboratorId/hourly-rate': ({
    companyId,
    collaboratorId,
  }) => ({ path: `/v1/companies/${companyId}/collaborators/${collaboratorId}/hourly-rate` }),
  'PUT /v1/companies/:companyId/collaborators/:collaboratorId/hourly-rate': ({
    companyId,
    collaboratorId,
  }) => ({
    path: `/v1/companies/${companyId}/collaborators/${collaboratorId}/hourly-rate`,
    body: {
      ...{ workAs: 'MEI', desiredPay: '3000', workExpenses: '0' },
      ...{ daysPerMonth: 22, hoursPerDay: '8' },
    },
  }),
  'GET /v1/companies/:companyId/team-costs': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/team-costs`,
  }),
  'GET /v1/companies/:companyId/agreements': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/agreements`,
  }),
  'POST /v1/companies/:companyId/agreements': ({ companyId, contactId }) => ({
    path: `/v1/companies/${companyId}/agreements`,
    body: {
      ...{ id: randomUUID(), party: 'CUSTOMER', contactId, kind: 'SERVICE' },
      ...{ description: 'Limpeza', startDate: '2025-01-15' },
    },
  }),
  'PATCH /v1/companies/:companyId/agreements/:agreementId': ({ companyId, agreementId }) => ({
    path: `/v1/companies/${companyId}/agreements/${agreementId}`,
    body: { ended: true },
  }),
  'GET /v1/companies/:companyId/vehicles': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/vehicles`,
  }),
  'POST /v1/companies/:companyId/vehicles': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/vehicles`,
    body: { id: randomUUID(), name: 'Moto', fuels: [{ fuel: 'GASOLINE' }], odometer: 1 },
  }),
  'GET /v1/companies/:companyId/vehicles/:vehicleId': ({ companyId, vehicleId }) => ({
    path: `/v1/companies/${companyId}/vehicles/${vehicleId}`,
  }),
  'PATCH /v1/companies/:companyId/vehicles/:vehicleId': ({ companyId, vehicleId }) => ({
    path: `/v1/companies/${companyId}/vehicles/${vehicleId}`,
    body: { name: 'Outro' },
  }),
  'POST /v1/companies/:companyId/vehicles/:vehicleId/parts': ({ companyId, vehicleId }) => ({
    path: `/v1/companies/${companyId}/vehicles/${vehicleId}/parts`,
    body: { id: randomUUID(), name: 'Óleo', quantity: '1', unitCost: '1', lifespanKm: 1 },
  }),
  'PATCH /v1/companies/:companyId/vehicles/:vehicleId/parts/:partId': ({
    companyId,
    vehicleId,
    partId,
  }) => ({
    path: `/v1/companies/${companyId}/vehicles/${vehicleId}/parts/${partId}`,
    body: { name: 'Outro' },
  }),
  'GET /v1/companies/:companyId/vehicles/:vehicleId/logs': ({ companyId, vehicleId }) => ({
    path: `/v1/companies/${companyId}/vehicles/${vehicleId}/logs`,
  }),
  'POST /v1/companies/:companyId/vehicles/:vehicleId/logs': ({ companyId, vehicleId }) => ({
    path: `/v1/companies/${companyId}/vehicles/${vehicleId}/logs`,
    body: { id: randomUUID(), kind: 'READING', date: '2026-01-01', odometer: 1 },
  }),
  'POST /v1/companies/:companyId/vehicles/:vehicleId/logs/:logId/cancellation': ({
    companyId,
    vehicleId,
    logId,
  }) => ({ path: `/v1/companies/${companyId}/vehicles/${vehicleId}/logs/${logId}/cancellation` }),
  'GET /v1/companies/:companyId/owner-pay': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/owner-pay`,
  }),
  'PUT /v1/companies/:companyId/owner-pay': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/owner-pay`,
    body: {
      ...{ monthlyIncome: '4000', daysPerMonth: 24, payDay: 5 },
      owner: { name: 'Dono Fictício', document: '111.444.777-35' },
    },
  }),
  'POST /v1/companies/:companyId/owner-pay/reserve-uses': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/owner-pay/reserve-uses`,
    body: {
      ...{ id: randomUUID(), kind: 'DAS', amount: '10', date: '2025-01-10', accountId: null },
    },
  }),
  'GET /v1/companies/:companyId/profit-goal': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/profit-goal`,
  }),
  'PUT /v1/companies/:companyId/profit-goal': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/profit-goal`,
    body: { profitPercent: '30' },
  }),
  'GET /v1/companies/:companyId/driver-goal': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/driver-goal`,
  }),
  'PUT /v1/companies/:companyId/driver-goal': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/driver-goal`,
    body: { monthlyIncome: '3000', daysPerMonth: 20 },
  }),
  'GET /v1/companies/:companyId/driver-shifts': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/driver-shifts?month=2025-01`,
  }),
  'POST /v1/companies/:companyId/driver-shifts': ({ companyId, vehicleId }) => ({
    path: `/v1/companies/${companyId}/driver-shifts`,
    body: { id: randomUUID(), vehicleId, startedAt: new Date().toISOString(), odometer: 2000 },
  }),
  'GET /v1/companies/:companyId/driver-shifts/:shiftId': ({ companyId, shiftId }) => ({
    path: `/v1/companies/${companyId}/driver-shifts/${shiftId}`,
  }),
  'POST /v1/companies/:companyId/driver-shifts/:shiftId/trips': ({ companyId, shiftId }) => ({
    path: `/v1/companies/${companyId}/driver-shifts/${shiftId}/trips`,
    body: { id: randomUUID(), occurredAt: new Date().toISOString(), amount: '20', kilometers: '5' },
  }),
  'POST /v1/companies/:companyId/driver-shifts/:shiftId/trips/:tripId/cancellation': ({
    companyId,
    shiftId,
    tripId,
  }) => ({
    path: `/v1/companies/${companyId}/driver-shifts/${shiftId}/trips/${tripId}/cancellation`,
  }),
  'POST /v1/companies/:companyId/driver-shifts/:shiftId/closing': ({
    companyId,
    shiftId,
    categoryId,
    accountId,
  }) => ({
    path: `/v1/companies/${companyId}/driver-shifts/${shiftId}/closing`,
    body: {
      id: randomUUID(),
      endedAt: new Date().toISOString(),
      odometer: 1010,
      income: {
        id: randomUUID(),
        categoryId,
        saleDate: todayInBrazil(),
        payment: { when: 'NOW', accountId },
      },
    },
  }),
  'POST /v1/companies/:companyId/driver-shifts/:shiftId/reopening': ({
    companyId,
    closedShiftId,
  }) => ({
    path: `/v1/companies/${companyId}/driver-shifts/${closedShiftId}/reopening`,
  }),
  'POST /v1/companies/:companyId/driver-shifts/:shiftId/cancellation': ({
    companyId,
    emptyShiftId,
  }) => ({
    path: `/v1/companies/${companyId}/driver-shifts/${emptyShiftId}/cancellation`,
  }),
  'GET /v1/companies/:companyId/recurring-titles': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/recurring-titles`,
  }),
  'POST /v1/companies/:companyId/recurring-titles': ({ companyId, categoryId }) => ({
    path: `/v1/companies/${companyId}/recurring-titles`,
    body: {
      id: randomUUID(),
      categoryId,
      amount: '10',
      description: 'Mensalidade',
      startDate: todayInBrazil(),
    },
  }),
  'PATCH /v1/companies/:companyId/recurring-titles/:recurringTitleId': ({
    companyId,
    recurringTitleId,
  }) => ({
    path: `/v1/companies/${companyId}/recurring-titles/${recurringTitleId}`,
    body: { amount: '20' },
  }),
  'POST /v1/companies/:companyId/recurring-titles/:recurringTitleId/end': ({
    companyId,
    recurringTitleId,
  }) => ({ path: `/v1/companies/${companyId}/recurring-titles/${recurringTitleId}/end` }),
  'POST /v1/companies/:companyId/financial-titles/:titleId/cancellation': ({
    companyId,
    titleId,
  }) => ({
    path: `/v1/companies/${companyId}/financial-titles/${titleId}/cancellation`,
    body: { reason: 'Lançado por engano' },
  }),
  'POST /v1/companies/:companyId/financial-titles/installments': ({ companyId, categoryId }) => ({
    path: `/v1/companies/${companyId}/financial-titles/installments`,
    body: {
      id: randomUUID(),
      categoryId,
      amount: '10',
      description: 'Encomenda',
      competenceDate: '2025-01-10',
      dueDate: '2025-02-10',
      installments: 2,
    },
  }),
  'POST /v1/companies/:companyId/financial-titles/installments/:planId/cancellation': ({
    companyId,
    planId,
  }) => ({
    path: `/v1/companies/${companyId}/financial-titles/installments/${planId}/cancellation`,
    body: { reason: 'Lançado por engano' },
  }),
  'GET /v1/companies/:companyId/bank-statements': ({ companyId, accountId }) => ({
    path: `/v1/companies/${companyId}/bank-statements?accountId=${accountId}`,
  }),
  'POST /v1/companies/:companyId/bank-statements': ({ companyId, accountId }) => ({
    path: `/v1/companies/${companyId}/bank-statements`,
    body: {
      id: randomUUID(),
      accountId,
      lines: [{ date: '2025-01-15', amount: '-5', description: 'Tarifa fictícia' }],
    },
  }),
  'DELETE /v1/companies/:companyId/bank-statements/:statementId': ({ companyId, statementId }) => ({
    path: `/v1/companies/${companyId}/bank-statements/${statementId}`,
  }),
  'POST /v1/companies/:companyId/bank-statements/matches': ({
    companyId,
    lineId,
    bankEntryId,
  }) => ({
    path: `/v1/companies/${companyId}/bank-statements/matches`,
    body: { matches: [{ lineId, kind: 'ENTRY', recordId: bankEntryId }] },
  }),
  'POST /v1/companies/:companyId/bank-statements/lines/:lineId/entry': ({
    companyId,
    lineId,
    expenseCategoryId,
  }) => ({
    path: `/v1/companies/${companyId}/bank-statements/lines/${lineId}/entry`,
    body: { id: randomUUID(), categoryId: expenseCategoryId, description: 'Tarifa fictícia' },
  }),
  'POST /v1/companies/:companyId/bank-statements/lines/:lineId/transfer': ({
    companyId,
    lineId,
    reserveId,
  }) => ({
    path: `/v1/companies/${companyId}/bank-statements/lines/${lineId}/transfer`,
    body: { id: randomUUID(), otherAccountId: reserveId },
  }),
  'POST /v1/companies/:companyId/bank-statements/lines/:lineId/settlement': ({
    companyId,
    lineId,
    payableId,
  }) => ({
    path: `/v1/companies/${companyId}/bank-statements/lines/${lineId}/settlement`,
    body: { id: randomUUID(), titleId: payableId },
  }),
  'PUT /v1/companies/:companyId/bank-statements/lines/:lineId/ignored': ({
    companyId,
    lineId,
  }) => ({
    path: `/v1/companies/${companyId}/bank-statements/lines/${lineId}/ignored`,
  }),
  'POST /v1/companies/:companyId/bank-statements/lines/:lineId/reopening': ({
    companyId,
    lineId,
  }) => ({
    path: `/v1/companies/${companyId}/bank-statements/lines/${lineId}/reopening`,
  }),
  'GET /v1/companies/:companyId/financial-transfers': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/financial-transfers?month=2025-01`,
  }),
  'POST /v1/companies/:companyId/financial-transfers': ({ companyId, accountId, reserveId }) => ({
    path: `/v1/companies/${companyId}/financial-transfers`,
    body: {
      id: randomUUID(),
      fromAccountId: accountId,
      toAccountId: reserveId,
      amount: '10',
      transferDate: '2025-01-10',
    },
  }),
  'POST /v1/companies/:companyId/financial-transfers/:transferId/reversal': ({
    companyId,
    transferId,
  }) => ({
    path: `/v1/companies/${companyId}/financial-transfers/${transferId}/reversal`,
    body: { reason: 'Valor errado' },
  }),
  'GET /v1/companies/:companyId/gross-revenue': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/gross-revenue?year=2025`,
  }),
  'PUT /v1/companies/:companyId/gross-revenue/categories/:categoryId': ({
    companyId,
    categoryId,
  }) => ({
    path: `/v1/companies/${companyId}/gross-revenue/categories/${categoryId}`,
    body: { fromYear: 2025, activity: 'COMMERCE' },
  }),
  'GET /v1/companies/:companyId/mei-obligations': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/mei-obligations?year=2025`,
  }),
  'PUT /v1/companies/:companyId/mei-obligations': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/mei-obligations`,
    body: { items: [{ obligation: 'DAS', period: '2025-01-01', doneOn: '2025-02-20' }] },
  }),
  'PUT /v1/companies/:companyId/mei-obligations/:obligation/:period': ({ companyId }) => ({
    path: `/v1/companies/${companyId}/mei-obligations/DAS/2025-01-01`,
    body: { doneOn: '2025-02-20' },
  }),
};

const quoteBody = (contactId: string) => ({
  contactId,
  issueDate: '2025-01-10',
  items: [{ description: 'Bolo', quantity: '1', unitPrice: '10' }],
});

interface Target {
  companyId: string;
  accountId: string;
  reserveId: string;
  categoryId: string;
  entryId: string;
  titleId: string;
  recurringTitleId: string;
  quoteId: string;
  productId: string;
  ingredientId: string;
  vehicleId: string;
  partId: string;
  logId: string;
  shiftId: string;
  closedShiftId: string;
  emptyShiftId: string;
  tripId: string;
  appointmentId: string;
  collaboratorId: string;
  serviceId: string;
  commissionPaymentId: string;
  expenseCategoryId: string;
  agreementId: string;
  productionId: string;
  orderId: string;
  invoiceId: string;
  planId: string;
  contactId: string;
  cardId: string;
  paymentId: string;
  transferId: string;
  statementId: string;
  lineId: string;
  payableId: string;
  bankEntryId: string;
}

let test: TestApp;
let routes: { method: string; path: string; key: string }[];

beforeAll(async () => {
  test = await startTestApp();
  const { router } = test.app.getHttpAdapter().getInstance();
  routes = router.stack
    .flatMap(({ route }) => (route ? [route] : []))
    .flatMap((route) =>
      route.stack.flatMap(({ method }) =>
        [route.path].flat().map((path: string) => {
          const verb = method.toUpperCase();
          return { method: verb, path, key: `${verb} ${path}` };
        }),
      ),
    )
    .filter(({ path }) => path.startsWith('/v1/'));
});
afterAll(() => test.app.close());

const send = (person: Person, method: string, path: string, body?: object) => {
  const call = person.http[method.toLowerCase() as 'get'](path);
  return body ? call.send(body) : call;
};

it('sem sessão, só as rotas públicas respondem', async () => {
  const open: string[] = [];
  for (const { method, path, key } of routes) {
    const { status } = await send(
      new Person(test),
      method,
      path.replace(/:\w+/g, () => randomUUID()),
      BODY_FIRST[key],
    );
    if (status !== 401) open.push(key);
  }
  expect(open.sort()).toEqual(PUBLIC.sort());
});

it('o dono de uma empresa não entra em nenhuma rota de administração', async () => {
  const person = await new Person(test).join();
  const { tenantId } = await person.registerCompany();
  const admin = routes.filter(({ path }) => path.startsWith(ADMIN));
  expect(admin.length).toBeGreaterThan(0);
  for (const { method, path, key } of admin) {
    const { status, body } = await send(person, method, path.replace(/:\w+/g, tenantId));
    expect({ key, status, code: body.code }).toEqual({
      key,
      status: 403,
      code: 'PERMISSION_DENIED',
    });
  }
});

it('toda rota que recebe um identificador tem um pedido de teste', () => {
  const withParameter = routes
    .filter(({ path }) => path.includes(':') && !path.startsWith(ADMIN))
    .map(({ key }) => key);
  expect(Object.keys(REQUESTS).sort()).toEqual(withParameter.sort());
});

it.each(Object.entries(REQUESTS))(
  'o identificador de outro tenant responde como inexistente em %s',
  async (key, build) => {
    const [victim, attacker] = await Promise.all([
      new Person(test).join(),
      new Person(test).join(),
    ]);
    const { companyId } = await victim.registerCompany();
    const target = { companyId, ...(await victim.registerFinancials(companyId)) };
    await attacker.registerCompany();
    const method = key.split(' ')[0]!;
    const { path, body } = build(target);
    const missing = build({
      companyId: randomUUID(),
      accountId: randomUUID(),
      reserveId: randomUUID(),
      categoryId: randomUUID(),
      entryId: randomUUID(),
      titleId: randomUUID(),
      recurringTitleId: randomUUID(),
      quoteId: randomUUID(),
      productId: randomUUID(),
      ingredientId: randomUUID(),
      vehicleId: randomUUID(),
      partId: randomUUID(),
      logId: randomUUID(),
      shiftId: randomUUID(),
      closedShiftId: randomUUID(),
      emptyShiftId: randomUUID(),
      tripId: randomUUID(),
      appointmentId: randomUUID(),
      collaboratorId: randomUUID(),
      serviceId: randomUUID(),
      commissionPaymentId: randomUUID(),
      expenseCategoryId: randomUUID(),
      agreementId: randomUUID(),
      productionId: randomUUID(),
      orderId: randomUUID(),
      invoiceId: randomUUID(),
      planId: randomUUID(),
      contactId: randomUUID(),
      cardId: randomUUID(),
      paymentId: randomUUID(),
      transferId: randomUUID(),
      statementId: randomUUID(),
      lineId: randomUUID(),
      payableId: randomUUID(),
      bankEntryId: randomUUID(),
    });

    const refused = await send(attacker, method, path, body);
    expect(refused.status).toBe(404);
    // A resposta não pode revelar que o registro existe.
    const unknown = await send(attacker, method, missing.path, missing.body);
    expect(unknown.body).toEqual(refused.body);
    // O mesmo pedido funciona para o dono: a recusa vem do isolamento, não de um pedido inválido.
    expect((await send(victim, method, path, body)).ok).toBe(true);
  },
);
