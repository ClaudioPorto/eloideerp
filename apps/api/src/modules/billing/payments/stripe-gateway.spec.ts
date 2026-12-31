import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import Stripe from 'stripe';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.ts';
import { parseConfig } from '../../../shared/config/config.ts';
import { StripeGateway } from './stripe-gateway.ts';

const SECRET = 'whsec_ficticio';
const price = new Prisma.Decimal('49.90');

interface Call {
  path: string;
  body: Record<string, string>;
  key: string | undefined;
}
type Answer = { status?: number; body: object };

/** Um Stripe de mentira: guarda os pedidos e responde o que o teste definir. */
let server: Server;
let calls: Call[] = [];
let answer: (call: Call) => Answer;
let gateway: StripeGateway;

const config = (env: Record<string, string>) =>
  parseConfig({
    WEB_ORIGIN: 'http://localhost:3000',
    DATABASE_URL: 'postgresql://u:s@localhost/eloide',
    AUTH_SECRET: 'x'.repeat(32),
    ...env,
  });

beforeAll(async () => {
  server = createServer((request, response) => {
    let text = '';
    request.on('data', (chunk: Buffer) => (text += chunk.toString()));
    request.on('end', () => {
      const call = {
        path: `${request.method} ${request.url?.split('?')[0]}`,
        body: Object.fromEntries(new URLSearchParams(text)),
        key: request.headers['idempotency-key'] as string | undefined,
      };
      calls.push(call);
      const { status = 200, body } = answer(call);
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
  gateway = new StripeGateway(
    config({
      STRIPE_SECRET_KEY: 'sk_test_ficticia',
      STRIPE_WEBHOOK_SECRET: SECRET,
      STRIPE_API_URL: `http://localhost:${(server.address() as AddressInfo).port}`,
    }),
  );
});
afterAll(() => server.close());
beforeEach(() => {
  calls = [];
});

it('cria o plano em reais, por mês e com os centavos exatos', async () => {
  answer = () => ({ body: { id: 'prod_1', default_price: 'price_1' } });
  expect(
    await gateway.createPlan({ id: 'abc', name: 'Essencial', price, interval: 'MONTH' }),
  ).toEqual({
    productId: 'prod_1',
    priceId: 'price_1',
  });
  expect(calls).toEqual([
    {
      path: 'POST /v1/products',
      key: 'plan-abc',
      body: {
        name: 'Essencial',
        'default_price_data[currency]': 'brl',
        'default_price_data[unit_amount]': '4990',
        'default_price_data[recurring][interval]': 'month',
      },
    },
  ]);
});

describe('página de pagamento', () => {
  const checkout = {
    tenantId: 'cliente',
    customerId: 'cus_1',
    priceId: 'price_1',
    price,
    interval: 'YEAR' as const,
    trialEnd: null,
    successUrl: 'http://localhost:3000/ok',
    cancelUrl: 'http://localhost:3000/voltar',
  };

  it('fecha as que ficaram abertas e identifica o cliente na assinatura', async () => {
    answer = ({ path }) => {
      if (path.startsWith('GET')) return { body: { data: [{ id: 'cs_velha' }] } };
      return { body: { id: 'cs_nova', url: 'https://checkout.stripe.com/x' } };
    };
    expect(await gateway.checkoutUrl(checkout)).toBe('https://checkout.stripe.com/x');
    expect(calls.map(({ path }) => path)).toEqual([
      'GET /v1/checkout/sessions',
      'POST /v1/checkout/sessions/cs_velha/expire',
      'POST /v1/checkout/sessions',
    ]);
    expect(calls[2]!.body).toMatchObject({
      mode: 'subscription',
      customer: 'cus_1',
      'line_items[0][price]': 'price_1',
      'subscription_data[metadata][tenant_id]': 'cliente',
      'payment_method_options[pix][mandate_options][amount]': '4990',
      'payment_method_options[pix][mandate_options][payment_schedule]': 'yearly',
    });
  });

  it('começa a cobrar no fim do teste, se faltam mais de dois dias', async () => {
    answer = ({ path }) => ({
      body: path.startsWith('GET') ? { data: [] } : { url: 'https://checkout.stripe.com/x' },
    });
    const trialIn = async (days: number) => {
      const trialEnd = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
      await gateway.checkoutUrl({ ...checkout, trialEnd });
      return { sent: calls.at(-1)!.body['subscription_data[trial_end]'], trialEnd };
    };
    const { sent, trialEnd } = await trialIn(30);
    expect(sent).toBe(String(Math.floor(trialEnd.getTime() / 1000)));
    expect((await trialIn(1)).sent).toBeUndefined();
  });

  it('sem Pix na conta do Stripe, abre com os outros meios', async () => {
    answer = ({ path, body }) => {
      if (path.startsWith('GET')) return { body: { data: [] } };
      if (Object.keys(body).some((name) => name.includes('pix'))) {
        const error = { type: 'invalid_request_error', message: 'Pix is not enabled' };
        return { status: 400, body: { error } };
      }
      return { body: { url: 'https://checkout.stripe.com/x' } };
    };
    expect(await gateway.checkoutUrl(checkout)).toBe('https://checkout.stripe.com/x');
  });

  it('outra recusa do Stripe vira uma mensagem sem detalhes', async () => {
    answer = () => ({
      status: 400,
      body: { error: { type: 'invalid_request_error', message: 'segredo interno' } },
    });
    await expect(gateway.checkoutUrl(checkout)).rejects.toMatchObject({
      status: 503,
      message: 'A cobrança não respondeu como esperado. Tente de novo em alguns minutos.',
    });
  });
});

it('lê a assinatura, com o período que fica no item', async () => {
  const subscription = {
    id: 'sub_1',
    customer: 'cus_1',
    metadata: { tenant_id: 'cliente' },
    status: 'past_due',
    cancel_at: null,
    cancel_at_period_end: true,
    start_date: 1_798_761_600,
    items: {
      data: [
        {
          current_period_end: 1_801_440_000,
          price: { product: 'prod_1', unit_amount: 4990, recurring: { interval: 'year' } },
        },
      ],
    },
  };
  answer = () => ({ body: subscription });
  const snapshot = await gateway.subscription('sub_1');
  expect(snapshot).toMatchObject({
    id: 'sub_1',
    tenantId: 'cliente',
    customerId: 'cus_1',
    productId: 'prod_1',
    status: 'PAST_DUE',
    interval: 'YEAR',
    currentPeriodEnd: new Date(1_801_440_000_000),
    cancelAt: new Date(1_801_440_000_000),
  });
  expect(snapshot!.price.toFixed(2)).toBe('49.90');
});

describe('avisos', () => {
  const notice = (type: string) => JSON.stringify({ type, data: { object: { id: 'sub_1' } } });
  const sign = (payload: string, secret = SECRET) =>
    Stripe.webhooks.generateTestHeaderString({ payload, secret });

  it('aceita o que o Stripe assinou e só olha para assinaturas', () => {
    const updated = notice('customer.subscription.updated');
    expect(gateway.readNotice(Buffer.from(updated), sign(updated))).toBe('sub_1');
    const other = notice('invoice.paid');
    expect(gateway.readNotice(Buffer.from(other), sign(other))).toBeNull();
  });

  it('recusa segredo errado e texto alterado', () => {
    const payload = notice('customer.subscription.updated');
    const read = (body: string, signature: string) => () =>
      gateway.readNotice(Buffer.from(body), signature);
    expect(read(payload, sign(payload, 'whsec_outro'))).toThrow('sem assinatura válida');
    expect(read(`${payload} `, sign(payload))).toThrow('sem assinatura válida');
  });
});

it('fica desligada sem as duas chaves', async () => {
  const off = new StripeGateway(config({}));
  expect(off.isEnabled).toBe(false);
  await expect(off.portalUrl('cus_1', 'http://localhost')).rejects.toThrow('não foi configurada');
});
