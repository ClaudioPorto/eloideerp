import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setContract } from '../scripts/lib/contract.ts';
import type { SubscriptionSnapshot } from '../src/modules/billing/payments/payment-gateway.ts';
import { addDays, endOfDay, todayInBrazil } from '../src/shared/time/civil-date.ts';
import { admin, asOperator, createPlan, notify, subscribe } from './billing.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

let test: TestApp;
let operator: Person;

beforeAll(async () => {
  test = await startTestApp();
  operator = await admin(test);
});
afterAll(() => test.app.close());

async function customer() {
  const person = await new Person(test).join();
  return { person, ...(await person.registerCompany()) };
}

const license = async (person: Person) =>
  (await person.http.get('/v1/contract').expect(200)).body as {
    capabilities: string[];
    contract: object | null;
  };
const page = async (person: Person) =>
  (await person.http.get('/v1/subscription').expect(200)).body as {
    subscription: Record<string, unknown> | null;
    plans: { id: string }[];
  };

/** O Stripe muda a assinatura e avisa. */
async function change(snapshot: SubscriptionSnapshot, data: Partial<SubscriptionSnapshot>) {
  test.payments.subscriptions.set(snapshot.id, { ...snapshot, ...data });
  await notify(test, snapshot.id).expect(204);
}

const contracts = (tenantId: string) =>
  test.database.withTenant(tenantId, (tx) =>
    tx.contract.findMany({ orderBy: { validFrom: 'asc' } }),
  );

describe('assinar', () => {
  it('a licença só muda quando o Stripe avisa que o pagamento foi feito', async () => {
    const { person, tenantId } = await customer();
    const planId = await createPlan(operator);
    const before = await page(person);
    expect(before.subscription).toBeNull();
    expect(before.plans).toContainEqual({
      id: planId,
      name: 'Plano Fictício',
      capabilities: ['COMPANY', 'FINANCIAL'],
      price: '49.90',
      interval: 'MONTH',
    });

    const { body } = await person.http
      .post('/v1/subscription/checkout')
      .send({ planId })
      .expect(200);
    expect(body).toEqual({ url: 'https://checkout.stripe.test/pagar' });
    expect(test.payments.checkouts.at(-1)).toMatchObject({
      tenantId,
      customerId: `cus_${tenantId}`,
      priceId: `price_${planId}`,
      successUrl: `${test.config.WEB_ORIGIN}/assinatura?pagamento=ok`,
    });
    expect(test.payments.customers.at(-1)).toEqual({
      tenantId,
      name: 'Empresa Fictícia',
      email: person.email,
    });
    expect((await license(person)).contract).toBeNull();

    const snapshot = test.payments.pay(planId);
    await notify(test, snapshot.id).expect(204);
    expect(await license(person)).toEqual({
      capabilities: ['COMPANY', 'FINANCIAL'],
      contract: { validFrom: expect.any(String), validTo: null },
      trialEndsAt: null,
    });
    expect((await page(person)).subscription).toMatchObject({
      plan: 'Plano Fictício',
      status: 'ACTIVE',
      price: '49.90',
      cancelAt: null,
    });
  });

  it('avisos repetidos e ao mesmo tempo não criam outra licença', async () => {
    const { person, tenantId } = await customer();
    const { snapshot } = await subscribe(test, person);
    const answers = await Promise.all([1, 2, 3].map(() => notify(test, snapshot.id)));
    expect(answers.map(({ status }) => status)).toEqual([204, 204, 204]);
    expect(await contracts(tenantId)).toHaveLength(1);
  });

  it('quem já assina não assina de novo e usa o mesmo cliente do Stripe', async () => {
    const { person, tenantId } = await customer();
    const { planId, snapshot } = await subscribe(test, person);
    const again = () => person.http.post('/v1/subscription/checkout').send({ planId });
    await again().expect(409);
    await change(snapshot, { status: 'CANCELED' });
    await again().expect(200);
    expect(test.payments.customers.filter((item) => item.tenantId === tenantId)).toHaveLength(1);
  });

  it('recusa plano que não existe ou saiu de venda', async () => {
    const { person } = await customer();
    const planId = await createPlan(operator);
    await operator.http.patch(`/v1/admin/plans/${planId}`).send({ archived: true }).expect(200);
    for (const id of [planId, randomUUID()]) {
      await person.http.post('/v1/subscription/checkout').send({ planId: id }).expect(404);
    }
    expect((await page(person)).plans.map(({ id }) => id)).not.toContain(planId);
  });

  it('a página de pagamento e recibos só existe para quem já abriu um pagamento', async () => {
    const { person, tenantId } = await customer();
    await person.http.post('/v1/subscription/portal').expect(404);
    await subscribe(test, person);
    const { body } = await person.http.post('/v1/subscription/portal').expect(200);
    expect(body).toEqual({ url: `https://billing.stripe.test/cus_${tenantId}` });
  });

  it('só o dono cuida da assinatura', async () => {
    const { tenantId } = await customer();
    const member = await new Person(test).join();
    await member.ownTenant('MEMBER', tenantId);
    await member.http.get('/v1/subscription').expect(403);
    await member.http.post('/v1/subscription/portal').expect(403);
  });
});

describe('planos no site', () => {
  it('quem não tem conta vê os planos à venda e os dias grátis, e nada mais', async () => {
    const [planId, archivedId] = [await createPlan(operator), await createPlan(operator)];
    await operator.http.patch(`/v1/admin/plans/${archivedId}`).send({ archived: true }).expect(200);
    const response = await new Person(test).http.get('/v1/offers').expect(200);
    const body = response.body as { plans: { id: string }[]; trialDays: number | null };
    expect(Object.keys(body)).toEqual(['plans', 'trialDays']);
    expect(body.trialDays).toBe(90);
    expect(body.plans).toContainEqual({
      id: planId,
      name: 'Plano Fictício',
      capabilities: ['COMPANY', 'FINANCIAL'],
      price: '49.90',
      interval: 'MONTH',
    });
    expect(body.plans.map(({ id }) => id)).not.toContain(archivedId);
  });
});

describe('teste grátis', () => {
  const trialEnd = async (person: Person) =>
    (await person.http.get('/v1/contract').expect(200)).body.trialEndsAt as string | null;

  it('quem cadastra a empresa usa tudo pelos dias da campanha, sem cartão', async () => {
    const { person } = await customer();
    const lastDay = addDays(todayInBrazil(), 90);
    expect(await trialEnd(person)).toBe(endOfDay(lastDay).toISOString());
    expect((await license(person)).capabilities).toEqual(['COMPANY', 'FINANCIAL', 'FISCAL']);
    expect((await page(person)).subscription).toBeNull();
  });

  it('quem assina durante o teste só paga depois dele', async () => {
    const { person } = await customer();
    const end = await trialEnd(person);
    const planId = await createPlan(operator, { interval: 'YEAR', price: '479' });
    await person.http.post('/v1/subscription/checkout').send({ planId }).expect(200);
    const { trialEnd: sent, interval } = test.payments.checkouts.at(-1)!;
    expect(sent?.toISOString()).toBe(end);
    expect(interval).toBe('YEAR');

    const snapshot = test.payments.pay(planId, { status: 'TRIALING' });
    await notify(test, snapshot.id).expect(204);
    expect(await trialEnd(person)).toBeNull();
    expect((await page(person)).subscription).toMatchObject({
      status: 'TRIALING',
      price: '479.00',
      interval: 'YEAR',
    });
  });

  it('quem volta a assinar não ganha outro teste', async () => {
    const { person } = await customer();
    const { planId, snapshot } = await subscribe(test, person);
    await change(snapshot, { status: 'CANCELED' });
    await person.http.post('/v1/subscription/checkout').send({ planId }).expect(200);
    expect(test.payments.checkouts.at(-1)!.trialEnd).toBeNull();
  });
});

describe('situação do pagamento', () => {
  it('com pagamento atrasado o acesso continua; sem pagamento ele acaba, e pagar o devolve', async () => {
    const { person, companyId, tenantId } = await customer();
    const { snapshot } = await subscribe(test, person);
    await change(snapshot, { status: 'PAST_DUE' });
    expect((await license(person)).capabilities).toEqual(['COMPANY', 'FINANCIAL']);

    await change(snapshot, { status: 'UNPAID' });
    expect((await license(person)).capabilities).toEqual([]);
    await person.http.get(`/v1/companies/${companyId}/financial-accounts`).expect(403);
    // Sem licença, ainda dá para resolver o pagamento.
    expect((await page(person)).subscription).toMatchObject({ status: 'UNPAID' });
    await person.http.post('/v1/subscription/portal').expect(200);

    await change(snapshot, { status: 'ACTIVE' });
    expect((await license(person)).capabilities).toEqual(['COMPANY', 'FINANCIAL']);
    expect(await contracts(tenantId)).toHaveLength(2);
  });

  it('quem pede o cancelamento usa até o fim do período', async () => {
    const { person } = await customer();
    const { snapshot } = await subscribe(test, person);
    const cancelAt = new Date('2090-02-01T12:00:00Z');
    await change(snapshot, { cancelAt });
    expect((await license(person)).capabilities).toEqual(['COMPANY', 'FINANCIAL']);
    expect((await page(person)).subscription).toMatchObject({ cancelAt: cancelAt.toISOString() });
    await change(snapshot, { cancelAt, status: 'CANCELED' });
    expect((await license(person)).capabilities).toEqual([]);
  });

  it('um pagamento que não se completou não mexe na licença que já existe', async () => {
    const { person } = await customer();
    const { snapshot } = await subscribe(test, person, { status: 'INCOMPLETE' });
    await change(snapshot, { status: 'INCOMPLETE_EXPIRED' });
    expect((await license(person)).capabilities).toEqual(['COMPANY', 'FINANCIAL', 'FISCAL']);
    expect((await page(person)).subscription).toBeNull();
  });

  it('o fim de uma assinatura não tira a licença dada à mão depois dela', async () => {
    const { person } = await customer();
    const { snapshot } = await subscribe(test, person);
    await change(snapshot, { status: 'CANCELED' });
    await asOperator((client) =>
      setContract(client, { email: person.email, resources: ['fiscal'] }),
    );
    await notify(test, snapshot.id).expect(204);
    expect((await license(person)).capabilities).toEqual(['COMPANY', 'FISCAL']);
  });

  it('trocar de plano no Stripe troca os recursos', async () => {
    const { person } = await customer();
    const { snapshot } = await subscribe(test, person);
    const other = await createPlan(operator, { capabilities: ['FINANCIAL', 'FISCAL'] });
    await change(snapshot, { productId: `prod_${other}` });
    expect((await license(person)).capabilities).toEqual(['COMPANY', 'FINANCIAL', 'FISCAL']);
  });

  it('uma leitura antiga não substitui a mais nova', async () => {
    const { person, tenantId } = await customer();
    const { snapshot } = await subscribe(test, person);
    const { payments } = test;
    const read = payments.subscription.bind(payments);
    let release!: () => void;
    const wait = new Promise<void>((resolve) => (release = resolve));
    // A primeira leitura vê a assinatura ativa e demora a chegar.
    payments.subscription = async () => {
      await wait;
      return snapshot;
    };
    const slow = notify(test, snapshot.id).then(({ status }) => status);
    await new Promise((resolve) => setTimeout(resolve, 100));
    payments.subscription = read;
    await change(snapshot, { status: 'CANCELED' });
    release();
    expect(await slow).toBe(204);
    expect((await license(person)).capabilities).toEqual([]);
    expect(await contracts(tenantId)).toHaveLength(1);
  });
});

describe('avisos', () => {
  it('recusa aviso sem assinatura válida', async () => {
    await notify(test, 'sub_qualquer', 'falsa').expect(400);
    const { person } = await customer();
    await person.http.post('/v1/stripe-notices').send({ subscription: 'sub_x' }).expect(400);
  });

  it('ignora aviso sobre outra coisa ou de assinatura criada por fora', async () => {
    await notify(test, null).expect(204);
    await notify(test, 'sub_desconhecida').expect(204);
  });

  it('não dá licença se a assinatura não é do cliente nem de um plano daqui', async () => {
    const [payer, victim] = [await customer(), await customer()];
    const { planId, snapshot } = await subscribe(test, payer.person);
    for (const forged of [{ tenantId: victim.tenantId }, { productId: 'prod_de_fora' }]) {
      const id = `sub_${randomUUID()}`;
      test.payments.subscriptions.set(id, { ...snapshot, ...forged, id });
      await notify(test, id).expect(204);
    }
    expect(planId).toBeTruthy();
    expect((await license(victim.person)).contract).toBeNull();
    expect(await contracts(payer.tenantId)).toHaveLength(1);
  });
});
