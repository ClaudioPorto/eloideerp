import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { expectAccessible } from './accessible';
import { createAccount, post } from './account';
import { todayInBrazil } from '../src/lib/dates';

test('lucro desejado: objetivo por km, hora e minuto, e preço de um serviço', async ({ page }) => {
  const { companyId } = await createAccount(page);
  const base = `companies/${companyId}`;
  const headers = { Origin: 'http://localhost:3000' };
  const change = async (method: 'put' | 'patch', path: string, data: object) => {
    const response = await page.request[method](`/api/v1/${base}/${path}`, { data, headers });
    expect(response.ok(), await response.text()).toBe(true);
  };
  await change('put', 'features/VEHICLES', { enabled: true });
  await change('put', 'driver-goal', { monthlyIncome: '3000', daysPerMonth: 20 });
  // Gasta R$ 0,60 de gasolina por km e tem o salário no custo.
  const vehicleId = randomUUID();
  await post(page, `${base}/vehicles`, {
    ...{ id: vehicleId, name: 'Gol', odometer: 50_000 },
    fuels: [{ fuel: 'GASOLINE', consumption: '10', fuelPrice: '6' }],
  });
  await page.goto('/empresa');
  const panel = page.getByRole('region', { name: 'Lucro desejado' });
  await panel.getByRole('button', { name: 'Definir lucro desejado' }).click();
  await page.getByLabel('Lucro desejado sobre o custo (%)').fill('muito');
  await page.getByLabel('Quantas horas trabalha por dia').fill('8');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Informe o lucro em %' })).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('Lucro desejado sobre o custo (%)').fill('30');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(panel).toContainText('30% sobre o custo');
  await expect(panel).toContainText('falta informar quantos km roda por dia');

  await change('patch', `vehicles/${vehicleId}`, {
    fixedCosts: { insurance: '2400', dailyKm: 150, includesSalary: true },
  });
  await page.goto('/empresa');
  await expect(panel).toContainText('Objetivo por km');
  await expect(panel).toContainText('Por dia, rodando 150 km');
  await expect(panel).toContainText('Por hora, em 8 horas por dia');
  await expect(panel).toContainText('Por minuto');
  await expect(panel).toContainText('23,1% do preço');
  await expectAccessible(page);
  await page.goto('/vendas/turnos');
  await expect(panel).toContainText('Objetivo por km');
  // R$ 3.722,42 e R$ 200 de seguro em 20 dias, mais R$ 90 de gasolina.
  const daily = page.getByRole('region', { name: 'Meta' });
  await expect(daily).toContainText(/Meta: fature por dia: R\$\s286,12/);
  await expect(daily).toContainText('Por km rodado');
  await expect(daily).toContainText('Por hora, em 8 horas por dia');
  await expectAccessible(page);
  await page.goto(`/vendas/veiculos/${vehicleId}`);
  await expect(page.getByRole('region', { name: 'Custo de cada km' })).toContainText('Objetivo:');
  await expectAccessible(page);

  // A parcela entra inteira, e a perda de valor fica à parte enquanto houver parcelas.
  await change('patch', `vehicles/${vehicleId}`, {
    fixedCosts: {
      ...{ insurance: '2400', dailyKm: 150, includesSalary: true },
      ...{ purchasePrice: '60000', resalePrice: '36000', yearsOfUse: 10 },
      extras: [
        {
          ...{ name: 'Financiamento', amount: '3000', period: 'MONTH' },
          bill: { nextDueDate: todayInBrazil(), installments: { total: 24, paid: 0 } },
        },
      ],
    },
  });
  await page.reload();
  const perKm = page.getByRole('region', { name: 'Custo de cada km' });
  await expect(perKm).toContainText(/^Custo de cada kmR\$\s2,9075/);
  await expect(page.getByRole('region', { name: 'Custos do ano' })).toContainText(
    'não entra no total enquanto houver parcelas a pagar',
  );
  await expect(perKm).toContainText(/Para pagar todas as contas do mês.*R\$\s2,91 por km/);
  await expectAccessible(page);
  await page.goto('/vendas/turnos');
  await expect(daily).toContainText(/Meta: fature por dia: R\$\s436,12/);
  await expect(panel).toContainText(
    /Só para pagar todas as contas, sem lucro, são R\$\s2,91 por km/,
  );
  await expectAccessible(page);

  const { id } = (await post(page, `${base}/products`, {
    ...{ name: 'Lavagem', kind: 'SERVICE', cost: '20', price: '22' },
  })) as { id: string };
  await page.goto(`/vendas/produtos/${id}`);
  const cost = page.getByRole('region', { name: 'Custo e lucro' });
  await expect(cost).toContainText('Preço para o lucro desejado: R$ 26,00');
  await expect(cost).toContainText('O preço de hoje dá 10%.');
  await expectAccessible(page);
  await cost.getByRole('button', { name: 'Usar este preço' }).click();
  await expect(cost).toContainText('Preço atualizado.');
  await expect(cost).toContainText('O preço de hoje dá 30%.');

  // Um lucro só deste serviço.
  await page.getByRole('button', { name: 'Editar cadastro' }).click();
  await page.getByLabel('Lucro desejado sobre o custo (%)').fill('50');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(cost).toContainText('Preço para o lucro desejado: R$ 30,00');
  await expect(cost).toContainText('o lucro deste item');
});
