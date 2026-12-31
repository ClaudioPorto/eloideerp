import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import supertest from 'supertest';
import { setPlatformAdmin } from '../scripts/lib/platform-admin.ts';
import type { SubscriptionSnapshot } from '../src/modules/billing/payments/payment-gateway.ts';
import { SIGNATURE } from './fake-payments.ts';
import { Person } from './person.ts';
import type { TestApp } from './test-app.ts';

/** Roda `work` com o papel dono das tabelas, como os comandos de quem opera o sistema. */
export async function asOperator<T>(work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Conta que administra o EloideERP, sem empresa. */
export async function admin(test: TestApp): Promise<Person> {
  const person = await new Person(test).join();
  await asOperator((client) => setPlatformAdmin(client, person.email, true));
  return person;
}

export async function createPlan(person: Person, plan: object = {}): Promise<string> {
  const { body } = await person.http
    .post('/v1/admin/plans')
    .send({
      id: randomUUID(),
      name: 'Plano Fictício',
      capabilities: ['FINANCIAL'],
      price: '49.90',
      interval: 'MONTH',
      ...plan,
    })
    .expect(201);
  return body.id as string;
}

/** Entrega um aviso, como o Stripe. */
export const notify = (test: TestApp, subscription: string | null, signature = SIGNATURE) =>
  supertest(test.app.getHttpServer())
    .post('/v1/stripe-notices')
    .set('stripe-signature', signature)
    .send({ subscription });

/** Assina um plano novo, com o pagamento feito e avisado. */
export async function subscribe(
  test: TestApp,
  person: Person,
  change: Partial<SubscriptionSnapshot> = {},
): Promise<{ planId: string; snapshot: SubscriptionSnapshot }> {
  const planId = await createPlan(await admin(test));
  await person.http.post('/v1/subscription/checkout').send({ planId }).expect(200);
  const snapshot = test.payments.pay(planId, change);
  await notify(test, snapshot.id).expect(204);
  return { planId, snapshot };
}
