import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { expectAccessible } from './accessible';
import { createAccount, post } from './account';
import { formatDate, timeInBrazil, todayInBrazil } from '../src/lib/dates';

test('mostra os turnos, compara os dias com a meta e divide a sobra entre as contas', async ({
  page,
}) => {
  const { companyId } = await createAccount(page);
  const base = `companies/${companyId}`;
  const create = async (path: string, data: object) =>
    ((await post(page, `${base}/${path}`, data)) as { id: string }).id;

  await page.goto('/vendas/turnos?mes=2025-03');
  await expect(page.getByText('Nenhum turno em março de 2025.')).toBeVisible();
  await expectAccessible(page);

  const accountId = await create('financial-accounts', {
    ...{ name: 'Carteira', kind: 'CASH', openingBalance: '0', openingDate: '2025-01-01' },
  });
  const categoryId = await create('financial-categories', { name: 'Corridas', kind: 'INCOME' });
  const billCategoryId = await create('financial-categories', { name: 'Casa', kind: 'EXPENSE' });
  for (const [description, amount] of [
    ['Aluguel', '750'],
    ['DAS do MEI', '250'],
  ]) {
    await create('recurring-titles', {
      ...{ id: randomUUID(), categoryId: billCategoryId, amount, description },
      startDate: todayInBrazil(),
    });
  }
  // Gasta R$ 0,60 por km.
  const vehicleId = await create('vehicles', {
    ...{ id: randomUUID(), name: 'Gol', odometer: 50_000 },
    fuels: [{ fuel: 'GASOLINE', consumption: '10', fuelPrice: '6' }],
  });
  // O km não pode ser menor que um já anotado: os dois turnos são de agora há pouco.
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  const start = minutesAgo(9);
  const day = todayInBrazil(start);
  /** Turno de 100 km, com uma corrida de 80 km. */
  const drive = async (startedAt: Date, endedAt: Date, odometer: number, amount: string) => {
    const shiftId = await create('driver-shifts', {
      ...{ id: randomUUID(), vehicleId, odometer, startedAt },
    });
    await create(`driver-shifts/${shiftId}/trips`, {
      ...{ id: randomUUID(), occurredAt: startedAt, amount, kilometers: '80' },
    });
    await create(`driver-shifts/${shiftId}/closing`, {
      ...{ id: randomUUID(), odometer: odometer + 100, endedAt },
      income: {
        ...{ id: randomUUID(), categoryId, saleDate: day },
        payment: { when: 'NOW', accountId },
      },
    });
  };
  await drive(start, minutesAgo(8), 50_000, '460');
  await drive(minutesAgo(7), minutesAgo(6), 50_100, '160');
  const openId = await create('driver-shifts', {
    ...{ id: randomUUID(), vehicleId, odometer: 50_200, startedAt: minutesAgo(5) },
  });

  // A meta: R$ 1.000 de contas, com o DAS, R$ 636,37 de 13º e férias e R$ 3.000 de salário, em 20 dias.
  await page.goto(`/vendas/turnos?mes=${day.slice(0, 7)}`);
  await expect(page.getByText(`Turno aberto desde ${formatDate(day)}`)).toBeVisible();
  await page.getByRole('button', { name: 'Informar salário e dias' }).click();
  await page.getByLabel('Seu nome').fill('Motorista Fictício');
  await page.getByLabel('Seu CPF').fill('529.982.247-25');
  await page.getByLabel('O que você faz na empresa').fill('Motorista');
  await page.getByLabel('Seu salário').fill('3000.5');
  await page.getByLabel('Quantos dias trabalha por mês').fill('20');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'como 3.000,00' })).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('Seu salário').fill('3.000,00');
  await page.getByRole('button', { name: 'Salvar' }).click();
  const goal = page.getByRole('region', { name: 'Meta' });
  await expect(goal).toContainText('R$ 231,82');
  await expect(goal).toContainText('Já sobrou 10,8% do total para pagar no mês, em 1 de 20 dias');
  // Com os km do dia, a meta é faturar: R$ 231,82 mais R$ 60,00 de gasolina, em 20 dias.
  const changed = await page.request.patch(`/api/v1/${base}/vehicles/${vehicleId}`, {
    data: { fixedCosts: { dailyKm: 100, includesSalary: true } },
    headers: { Origin: 'http://localhost:3000' },
  });
  expect(changed.ok(), await changed.text()).toBe(true);
  await page.reload();
  await expect(goal).toContainText(/Já faturou R\$\s620,00 de R\$\s5\.836,40, em 1 de 20 dias/);
  await expect(goal).toContainText(/Média por km já faturada:?\s*R\$\s3,10/);

  // Sobraram R$ 400 e R$ 100, e o turno aberto ainda não tem corridas: três quartos para o aluguel.
  const split = page.getByRole('region', { name: 'Divisão entre as contas' });
  await expect(split.getByRole('listitem').first()).toContainText('R$ 375,00 de R$ 750,00');
  await expect(split.getByRole('listitem').last()).toContainText('R$ 125,00 de R$ 250,00');
  await expect(split).toContainText('Falta para as contas: R$ 500,00');

  const today = page.getByRole('table', { name: 'Dia a dia' }).getByRole('row').last();
  await expect(today).toContainText(formatDate(day));
  await expect(today).toContainText('Turno aberto');
  await expect(page.getByRole('region', { name: 'Por semana' })).toContainText('R$ 620,00');
  await expectAccessible(page);

  const time = timeInBrazil(start);
  await page
    .getByRole('link', { name: `Ver corridas do turno de ${formatDate(day)}, às ${time}` })
    .click();
  await expect(page.getByRole('heading', { name: `Turno de ${formatDate(day)}` })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Resultado' })).toContainText('Lucro: R$ 400,00');
  await expect(page.getByRole('region', { name: 'Quilometragem' })).toContainText('20 km');
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Ver no Financeiro' }).click();
  await expect(page).toHaveURL(`/financeiro?mes=${day.slice(0, 7)}`);

  // O gás é o padrão do turno; ele acabou, e a corrida com gasolina não pagou o custo.
  const fuels = [
    { fuel: 'GASOLINE', consumption: '10', fuelPrice: '6' },
    { fuel: 'GAS', consumption: '12', fuelPrice: '4.8' },
  ];
  const updated = await page.request.patch(`/api/v1/${base}/vehicles/${vehicleId}`, {
    data: { fuels },
    headers: { Origin: 'http://localhost:3000' },
  });
  expect(updated.ok(), await updated.text()).toBe(true);
  await post(page, `${base}/driver-shifts/${openId}/trips`, {
    ...{ id: randomUUID(), occurredAt: minutesAgo(4), amount: '32', kilometers: '10' },
    fuel: 'GAS',
  });
  await post(page, `${base}/driver-shifts/${openId}/trips`, {
    ...{ id: randomUUID(), occurredAt: minutesAgo(3), amount: '5', kilometers: '10' },
    fuel: 'GASOLINE',
  });
  await page.goto(`/vendas/turnos/${openId}`);
  const trips = page.getByRole('table', { name: 'Corridas' }).getByRole('row');
  await expect(trips.filter({ hasText: 'Gás (GNV)' })).toContainText('R$ 3,20');
  const loss = trips.filter({ hasText: 'Gasolina' });
  await expect(loss).toContainText('R$ 0,50');
  await expect(loss).toContainText(/Prejuízo de R\$\s\d/);
  await expectAccessible(page);
});
