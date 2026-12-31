import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import { expect, vi } from 'vitest';
import type { MembershipRole } from '../src/generated/prisma/enums.ts';
import { todayInBrazil } from '../src/shared/time/civil-date.ts';
import type { TestApp } from './test-app.ts';

export const PASSWORD = 'senha-de-teste-1';

/** Usuário fictício com cookies e IP próprios, para não disputar o limite de tentativas. */
export class Person {
  readonly name = 'Pessoa de Teste';
  readonly email = `pessoa-${randomUUID()}@example.com`;
  readonly ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  readonly http: ReturnType<typeof request.agent>;

  constructor(private readonly test: TestApp) {
    this.http = this.device();
  }

  /** Outro navegador da mesma pessoa. */
  device() {
    return request
      .agent(this.test.app.getHttpServer())
      .set('Origin', this.test.config.WEB_ORIGIN)
      .set('X-Forwarded-For', this.ip);
  }

  signUp(password = PASSWORD) {
    const { name, email } = this;
    return this.http.post('/v1/auth/sign-up/email').send({ name, email, password });
  }

  signIn(password = PASSWORD, http = this.http) {
    return http.post('/v1/auth/sign-in/email').send({ email: this.email, password });
  }

  /** Espera o e-mail cujo link aponta para `path` e devolve o token. */
  mailToken(path: string): Promise<string> {
    return vi.waitFor(() => {
      const texts = this.test.mailer.to(this.email).map((message) => message.text);
      const token = texts.join('\n').match(new RegExp(`${path}\\?token=(\\S+)`))?.[1];
      if (!token) throw new Error(`Nenhum e-mail com link para ${path}`);
      return decodeURIComponent(token);
    }, 5_000);
  }

  /** Cadastra, confirma o e-mail e entra. */
  async join(): Promise<this> {
    await this.signUp().expect(200);
    const token = await this.mailToken('/confirmar-email');
    await this.http.get('/v1/auth/verify-email').query({ token }).expect(200);
    await this.signIn().expect(200);
    return this;
  }

  async userId(): Promise<string> {
    const { email } = this;
    const user = await this.test.database.identity.user.findUnique({ where: { email } });
    expect(user).not.toBeNull();
    return user!.id;
  }

  /** Cadastra a empresa pela API, como na tela. */
  async registerCompany(): Promise<{ companyId: string; tenantId: string }> {
    const { body } = await this.http
      .post('/v1/companies')
      .send({ cnpj: '12ABC34501DE35', legalName: 'Empresa Fictícia', meiSince: '2024-03-15' })
      .expect(201);
    const scope = await this.http.get('/v1/scope').expect(200);
    return { companyId: body[0].id, tenantId: scope.body.tenantId };
  }

  /** Cadastra duas contas e um registro de cada tipo na empresa. */
  async registerFinancials(companyId: string) {
    const path = `/v1/companies/${companyId}`;
    const account = await this.http
      .post(`${path}/financial-accounts`)
      .send({ name: 'Caixa', kind: 'CASH', openingBalance: '0', openingDate: '2025-01-01' })
      .expect(201);
    const category = await this.http
      .post(`${path}/financial-categories`)
      .send({ name: 'Vendas', kind: 'INCOME' })
      .expect(201);
    const reserve = await this.http
      .post(`${path}/financial-accounts`)
      .send({ name: 'Reserva', kind: 'SAVINGS', openingBalance: '0', openingDate: '2025-01-01' })
      .expect(201);
    const ids = {
      accountId: account.body.id as string,
      categoryId: category.body.id as string,
    };
    const transfer = await this.http
      .post(`${path}/financial-transfers`)
      .send({
        id: randomUUID(),
        fromAccountId: ids.accountId,
        toAccountId: reserve.body.id,
        amount: '10.00',
        transferDate: '2025-01-10',
      })
      .expect(201);
    const contact = await this.http
      .post(`${path}/contacts`)
      .send({ name: 'Cliente Fictício', document: '529.982.247-25' })
      .expect(201);
    const card = await this.http
      .post(`${path}/credit-cards`)
      .send({ name: 'Cartão Fictício', closingDay: 25, dueDay: 5 })
      .expect(201);
    const expense = await this.http
      .post(`${path}/financial-categories`)
      .send({ name: 'Combustível fictício', kind: 'EXPENSE' })
      .expect(201);
    const cardId = card.body.id as string;
    const purchase = {
      categoryId: expense.body.id as string,
      cardId,
      amount: '100',
      description: 'Compra fictícia no cartão',
      competenceDate: '2025-01-05',
    };
    const entry = await this.http
      .post(`${path}/financial-entries`)
      .send({
        ...ids,
        id: randomUUID(),
        amount: '100.00',
        description: 'Venda fictícia',
        competenceDate: '2025-01-10',
        paymentDate: '2025-01-10',
      })
      .expect(201);
    await this.http
      .patch(`${path}/financial-entries/${entry.body.id}`)
      .send({ ...ids, contactId: contact.body.id })
      .expect(200);
    const title = await this.http
      .post(`${path}/financial-titles`)
      .send({
        id: randomUUID(),
        categoryId: ids.categoryId,
        amount: '100.00',
        description: 'Encomenda fictícia',
        competenceDate: '2025-01-10',
        dueDate: '2025-02-10',
      })
      .expect(201);
    const plan = await this.http
      .post(`${path}/financial-titles/installments`)
      .send({
        id: randomUUID(),
        categoryId: ids.categoryId,
        amount: '100.00',
        description: 'Encomenda parcelada',
        competenceDate: '2025-01-10',
        dueDate: '2025-02-10',
        installments: 2,
      })
      .expect(201);
    // Uma compra na fatura paga, abaixo, e outra na fatura ainda em aberto.
    for (const dueDate of ['2025-02-05', '2025-03-05']) {
      await this.http
        .post(`${path}/financial-titles`)
        .send({ ...purchase, dueDate, id: randomUUID() })
        .expect(201);
    }
    const recurring = await this.http
      .post(`${path}/recurring-titles`)
      .send({
        id: randomUUID(),
        categoryId: expense.body.id,
        cardId,
        contactId: contact.body.id,
        amount: '50',
        description: 'Assinatura fictícia',
        startDate: todayInBrazil(),
      })
      .expect(201);
    await this.http
      .patch(`${path}/financial-titles/${title.body.id}`)
      .send({ categoryId: ids.categoryId, contactId: contact.body.id })
      .expect(200);
    const product = await this.http
      .post(`${path}/products`)
      .send({ kind: 'PRODUCT', name: 'Bolo fictício', price: '40' })
      .expect(201);
    const flour = await this.http
      .post(`${path}/products`)
      .send({ kind: 'PRODUCT', forSale: false, name: 'Farinha fictícia', unit: 'KILOGRAM' })
      .expect(201);
    await this.http
      .put(`${path}/products/${product.body.id}/recipe`)
      .send({ yield: '1', items: [{ productId: flour.body.id, quantity: '0.5' }] })
      .expect(200);
    await this.http
      .post(`${path}/products/${flour.body.id}/stock-movements`)
      .send({ id: randomUUID(), kind: 'ENTRY', quantity: '5' })
      .expect(200);
    await this.http
      .put(`${path}/products/${flour.body.id}/suppliers/${contact.body.id}`)
      .send({ package: { name: 'saco', quantity: '2' }, price: '9.90', deliveryDays: 3 })
      .expect(200);
    // Um pedido aberto e dois recebidos: um já pago e outro a pagar.
    const order = async () =>
      (
        await this.http
          .post(`${path}/purchase-orders`)
          .send({
            id: randomUUID(),
            contactId: contact.body.id,
            items: [{ productId: flour.body.id, quantity: '2' }],
          })
          .expect(201)
      ).body.id as string;
    const orderId = await order();
    const expenseCategory = await this.http
      .post(`${path}/financial-categories`)
      .send({ name: 'Ingredientes fictícios', kind: 'EXPENSE' })
      .expect(201);
    for (const payment of [
      { when: 'NOW', accountId: account.body.id },
      { when: 'LATER', dueDate: '2025-02-10', installments: 1 },
    ]) {
      await this.http
        .post(`${path}/purchase-orders/${await order()}/receipt`)
        .send({
          items: [{ productId: flour.body.id, quantity: '2' }],
          expense: {
            id: randomUUID(),
            categoryId: expenseCategory.body.id,
            amount: '20',
            purchaseDate: '2025-01-12',
            payment,
          },
        })
        .expect(200);
    }
    // Uma nota só com o fornecedor, uma já paga, uma a pagar e uma que entrega um pedido.
    const invoiceId = randomUUID();
    const invoiced = (payment: object) => ({
      id: randomUUID(),
      categoryId: expenseCategory.body.id,
      amount: '15',
      purchaseDate: '2025-01-12',
      payment,
    });
    for (const invoice of [
      { id: invoiceId },
      { expense: invoiced({ when: 'NOW', accountId: account.body.id }) },
      {
        expense: invoiced({ when: 'LATER', dueDate: '2025-02-12', installments: 1 }),
      },
      { purchaseOrderId: await order() },
    ]) {
      await this.http
        .post(`${path}/purchase-invoices`)
        .send({
          id: randomUUID(),
          source: 'MANUAL',
          issueDate: '2025-01-12',
          total: '15',
          supplier: { id: contact.body.id },
          items: [
            {
              description: 'Farinha fictícia da nota',
              quantity: '1',
              unitsEach: '1',
              total: '15',
              product: { id: flour.body.id },
            },
          ],
          ...invoice,
        })
        .expect(201);
    }
    const productionId = randomUUID();
    await this.http
      .post(`${path}/products/${product.body.id}/productions`)
      .send({ id: productionId, quantity: '1' })
      .expect(200);
    const trip = await this.http
      .post(`${path}/products`)
      .send({ kind: 'SERVICE', name: 'Viagem fictícia', price: '2.50', unit: 'KILOMETER' })
      .expect(201);
    const vehicleId = randomUUID();
    const partId = randomUUID();
    await this.http
      .post(`${path}/vehicles`)
      .send({
        id: vehicleId,
        name: 'Carro fictício',
        fuels: [{ fuel: 'GASOLINE' }, { fuel: 'ETHANOL' }],
        odometer: 1000,
      })
      .expect(201);
    await this.http
      .patch(`${path}/vehicles/${vehicleId}`)
      .send({
        fixedCosts: {
          yearlyKm: 20_000,
          extras: [{ name: 'Financiamento', amount: '900', period: 'MONTH' }],
        },
      })
      .expect(200);
    await this.http
      .post(`${path}/vehicles/${vehicleId}/parts`)
      .send({
        id: partId,
        name: 'Pneu fictício',
        productId: flour.body.id,
        quantity: '1',
        unitCost: '400',
        lifespanKm: 50_000,
      })
      .expect(201);
    const spending = (payment: object) => ({
      id: randomUUID(),
      categoryId: expense.body.id,
      amount: '60',
      purchaseDate: todayInBrazil(),
      payment,
    });
    const logId = randomUUID();
    for (const log of [
      { id: logId, kind: 'REPLACEMENT', partId },
      {
        kind: 'REFUEL',
        ...{ liters: '10', amount: '60' },
        expense: spending({ when: 'NOW', accountId: account.body.id }),
      },
      {
        kind: 'REFUEL',
        ...{ liters: '10', amount: '60' },
        expense: spending({ when: 'LATER', dueDate: todayInBrazil(), installments: 1 }),
      },
    ]) {
      await this.http
        .post(`${path}/vehicles/${vehicleId}/logs`)
        .send({ id: randomUUID(), date: todayInBrazil(), odometer: 1000, ...log })
        .expect(201);
    }
    const quote = async () =>
      (
        await this.http
          .post(`${path}/quotes`)
          .send({
            id: randomUUID(),
            contactId: contact.body.id,
            issueDate: '2025-01-10',
            items: [
              {
                description: 'Bolo fictício',
                productId: product.body.id,
                quantity: '1.5',
                unitPrice: '40.00',
              },
              {
                description: 'Viagem fictícia',
                productId: trip.body.id,
                quantity: '10',
                unitPrice: '2.50',
              },
            ],
          })
          .expect(201)
      ).body.id as string;
    const quoteId = await quote();
    // Uma venda já recebida e outra a receber.
    for (const payment of [
      { when: 'NOW', accountId: account.body.id },
      { when: 'LATER', dueDate: '2025-02-10', installments: 1 },
    ]) {
      await this.http
        .post(`${path}/quotes/${await quote()}/approval`)
        .send({ id: randomUUID(), categoryId: ids.categoryId, saleDate: '2025-01-12', payment })
        .expect(200);
    }
    // Um turno já recebido, um a receber, um aberto com corrida e um aberto por engano.
    const now = new Date().toISOString();
    const post = (url: string, data: object, status = 201) =>
      this.http
        .post(`${path}/${url}`)
        .send({ id: randomUUID(), ...data })
        .expect(status);
    const shift = async (vehicle: string, odometer: number) =>
      (await post('driver-shifts', { vehicleId: vehicle, startedAt: now, odometer })).body
        .id as string;
    const car = async () =>
      (
        await post('vehicles', {
          name: 'Outro carro fictício',
          fuels: [{ fuel: 'GASOLINE' }],
          odometer: 1000,
        })
      ).body.id as string;
    const ride = { occurredAt: now, amount: '30', kilometers: '9.5' };
    let closedShiftId = '';
    for (const [index, payment] of [
      { when: 'NOW', accountId: account.body.id as string },
      { when: 'LATER', dueDate: todayInBrazil(), installments: 1 },
    ].entries()) {
      closedShiftId = await shift(vehicleId, 1000 + index * 10);
      await post(`driver-shifts/${closedShiftId}/trips`, ride);
      await post(
        `driver-shifts/${closedShiftId}/closing`,
        {
          endedAt: now,
          odometer: 1010 + index * 10,
          income: {
            id: randomUUID(),
            categoryId: ids.categoryId,
            saleDate: todayInBrazil(new Date(now)),
            payment,
          },
        },
        200,
      );
    }
    const shiftId = await shift(await car(), 1000);
    const tripId = randomUUID();
    await post(`driver-shifts/${shiftId}/trips`, { ...ride, id: tripId });
    const emptyShiftId = await shift(await car(), 1000);
    await this.http
      .put(`${path}/driver-goal`)
      .send({ monthlyIncome: '4000', daysPerMonth: 24 })
      .expect(200);
    await this.http.put(`${path}/profit-goal`).send({ profitPercent: '30' }).expect(200);
    await this.http
      .put(`${path}/owner-pay`)
      .send({
        ...{ monthlyIncome: '4000', daysPerMonth: 24, payDay: 5 },
        owner: { name: 'Dono Fictício', document: '111.444.777-35', specialty: 'Motorista' },
      })
      .expect(200);
    // O sistema só guarda no dia do pagamento: aqui, já há dinheiro na reserva.
    const scope = await this.http.get('/v1/scope').expect(200);
    const { tenantId } = scope.body as { tenantId: string };
    const createdBy = await this.userId();
    const saved = { tenantId, companyId, kind: 'DAS', movedOn: new Date('2025-01-05') } as const;
    await this.test.database.withTenant(tenantId, (tx) =>
      tx.reserveMovement.createMany({
        data: [
          { ...saved, id: randomUUID(), amount: -1, createdBy, expenseEntryId: entry.body.id },
          { ...saved, id: randomUUID(), amount: 100 },
        ],
      }),
    );
    const collaborator = await this.http
      .post(`${path}/contacts`)
      .send({
        ...{ name: 'Bia Fictícia', specialty: 'Cabeleireira' },
        ...{ bond: 'COMMISSION', commissionRate: '40' },
        ...{ isCustomer: false, isSupplier: false, isCollaborator: true },
      })
      .expect(201);
    await this.http
      .put(`${path}/collaborators/${collaborator.body.id}/hourly-rate`)
      .send({
        ...{ workAs: 'MEI', desiredPay: '3000', workExpenses: '200' },
        ...{ daysPerMonth: 22, hoursPerDay: '7.5' },
      })
      .expect(200);
    const appointment = await this.http
      .post(`${path}/appointments`)
      .send({
        id: randomUUID(),
        contactId: contact.body.id,
        collaboratorId: collaborator.body.id,
        title: 'Visita fictícia',
        date: '2025-01-15',
        start: '09:00',
        end: '10:00',
      })
      .expect(201);
    // Dois serviços concluídos: um com a comissão paga, e outro que falta pagar.
    const service = async () => {
      const id = randomUUID();
      await post('appointments', {
        ...{ id, collaboratorId: collaborator.body.id as string, title: 'Corte fictício' },
        ...{ date: '2025-01-16', start: '09:00', end: '10:00', status: 'DONE', amount: '100' },
      });
      return id;
    };
    const [paidServiceId, serviceId] = [await service(), await service()];
    const commissionPaymentId = randomUUID();
    await post(`collaborators/${collaborator.body.id}/commission-payments`, {
      ...{ id: commissionPaymentId, appointmentIds: [paidServiceId] },
      expense: {
        ...{ id: randomUUID(), categoryId: expense.body.id as string, amount: '40' },
        purchaseDate: '2025-01-17',
        payment: { when: 'NOW', accountId: account.body.id as string },
      },
    });
    const agreement = await this.http
      .post(`${path}/agreements`)
      .send({
        id: randomUUID(),
        party: 'CUSTOMER',
        contactId: contact.body.id,
        kind: 'MAINTENANCE',
        description: 'Manutenção fictícia',
        startDate: '2025-01-15',
      })
      .expect(201);
    const paymentId = randomUUID();
    await this.http
      .post(`${path}/credit-cards/${cardId}/invoice-payments`)
      .send({
        id: paymentId,
        dueDate: '2025-02-05',
        accountId: account.body.id as string,
        amount: '100',
        paymentDate: '2025-02-05',
      })
      .expect(201);
    await this.http
      .patch(`${path}/credit-cards/${cardId}/invoice-payments/${paymentId}`)
      .send({ accountId: reserve.body.id })
      .expect(200);
    // Um extrato do banco com quatro linhas: um lançamento, uma transferência, uma fatura e outra
    // sem resposta. O lançamento e a transferência são do caixa; a fatura, da reserva.
    const statement = async (accountId: string, lines: object[]) => {
      const id = randomUUID();
      await post('bank-statements', { id, accountId, lines });
      const review = await this.http
        .get(`${path}/bank-statements?accountId=${accountId}`)
        .expect(200);
      return { id, lines: review.body.lines as { id: string; amount: string }[] };
    };
    const bank = await statement(ids.accountId, [
      { date: '2025-01-10', amount: '100', description: 'Pix fictício' },
      { date: '2025-01-10', amount: '-10', description: 'Depósito fictício' },
      { date: '2025-01-11', amount: '-7.77', description: 'Tarifa fictícia' },
    ]);
    const reserveBank = await statement(reserve.body.id as string, [
      { date: '2025-02-05', amount: '-100', description: 'Fatura fictícia' },
    ]);
    const lineOf = (amount: string) => bank.lines.find((line) => line.amount === amount)!.id;
    for (const [lineId, kind, recordId] of [
      [lineOf('100.00'), 'ENTRY', entry.body.id],
      [lineOf('-10.00'), 'TRANSFER', transfer.body.id],
      [reserveBank.lines[0]!.id, 'INVOICE_PAYMENT', paymentId],
    ]) {
      await post('bank-statements/matches', { matches: [{ lineId, kind, recordId }] }, 204);
    }
    // Dois jeitos de responder à linha que ficou: uma saída já registrada e uma conta em aberto.
    const fee = {
      ...{ categoryId: expense.body.id as string, amount: '7.77', competenceDate: '2025-01-11' },
      description: 'Tarifa fictícia',
    };
    const bankEntryId = randomUUID();
    await post('financial-entries', {
      ...{ ...fee, id: bankEntryId, accountId: ids.accountId, paymentDate: '2025-01-11' },
    });
    const payableId = randomUUID();
    await post('financial-titles', { ...fee, id: payableId, dueDate: '2025-01-11' });
    return {
      ...ids,
      bankEntryId,
      payableId,
      statementId: bank.id,
      lineId: lineOf('-7.77'),
      reserveId: reserve.body.id as string,
      contactId: contact.body.id as string,
      cardId,
      paymentId,
      entryId: entry.body.id as string,
      titleId: title.body.id as string,
      recurringTitleId: recurring.body.id as string,
      quoteId,
      productId: product.body.id as string,
      productionId,
      orderId,
      invoiceId,
      ingredientId: flour.body.id as string,
      vehicleId,
      partId,
      logId,
      shiftId,
      closedShiftId,
      emptyShiftId,
      tripId,
      appointmentId: appointment.body.id as string,
      collaboratorId: collaborator.body.id as string,
      serviceId,
      commissionPaymentId,
      expenseCategoryId: expense.body.id as string,
      agreementId: agreement.body.id as string,
      planId: plan.body[0].installmentPlanId as string,
      transferId: transfer.body.id as string,
    };
  }

  /** Cria um tenant e o vínculo diretamente no banco; o cadastro da empresa é a F0-05. */
  async ownTenant(
    role: MembershipRole = 'OWNER',
    tenantId: string = randomUUID(),
    company: { enabled?: boolean; entitledFrom?: Date; entitledUntil?: Date | null } = {},
  ) {
    const { enabled = true, entitledFrom = new Date('2020-01-01'), entitledUntil = null } = company;
    const userId = await this.userId();
    await this.test.database.withTenant(tenantId, async (tx) => {
      const exists = await tx.tenant.findUnique({ where: { id: tenantId } });
      if (!exists) {
        const capability = 'COMPANY';
        await tx.tenant.create({ data: { id: tenantId } });
        if (enabled) await tx.tenantCapability.create({ data: { tenantId, capability } });
        await tx.tenantEntitlement.create({
          data: {
            tenantId,
            id: randomUUID(),
            capability,
            validFrom: entitledFrom,
            validTo: entitledUntil,
          },
        });
      }
      await tx.membership.create({ data: { tenantId, userId, role } });
    });
    return tenantId;
  }
}
