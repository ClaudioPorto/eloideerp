import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { addDays, formatDate, todayInBrazil } from '../src/lib/dates';
import { lastDueDateOf } from '../src/lib/vehicle-bills';
import { expectAccessible } from './accessible';
import { createAccount, post } from './account';

test('o financiamento vira conta fixa, com as parcelas que faltam', async ({ page }) => {
  const { companyId } = await createAccount(page);
  const vehicle = (await post(page, `companies/${companyId}/vehicles`, {
    ...{ id: randomUUID(), name: 'Gol', odometer: 50_000 },
    fuels: [{ fuel: 'GASOLINE', consumption: '10', fuelPrice: '6' }],
  })) as { id: string };
  const next = addDays(todayInBrazil(), 5);
  const last = lastDueDateOf(next, { total: 48, paid: 12 });
  const vehiclePage = `/vendas/veiculos/${vehicle.id}`;

  await page.goto(vehiclePage);
  await page.getByRole('button', { name: 'Informar custos do ano' }).click();
  await page.getByRole('button', { name: 'Adicionar conta' }).click();
  const first = page.getByRole('group', { name: 'Conta 1' });
  await first.getByLabel('Valor da parcela').fill('900');
  await first.getByLabel('Vencimento da próxima parcela').fill(next);
  await first.getByLabel('Total de parcelas').fill('48');
  await first.getByLabel('Parcelas já pagas').fill('12');
  await expect(first).toContainText(`a última vence em ${formatDate(last)}`);
  await page.getByRole('button', { name: 'Adicionar conta' }).click();
  const second = page.getByRole('group', { name: 'Conta 2' });
  await second.getByLabel('O que é?').selectOption('Outra conta');
  await second.getByLabel('Nome da conta').fill('Garagem');
  await second.getByLabel('Valor').fill('150');
  await second.getByLabel('Próximo vencimento').fill(next);
  await expect(second).toContainText('sem data para acabar');
  await page.getByLabel('Quantos km roda por dia').fill('100');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();

  const yearly = page.getByRole('region', { name: 'Custos do ano' });
  await expect(yearly).toContainText(`Parcela 13 de 48, a última em ${formatDate(last)}.`);
  await expect(yearly).toContainText('Total por anoR$ 12.600,00');
  await yearly.getByText('Ver as 36 parcelas que faltam').click();
  await expect(yearly.getByRole('listitem').last()).toContainText(
    `48 de 48, em ${formatDate(last)}`,
  );
  await expectAccessible(page);

  await page.goto('/financeiro/fixas');
  const main = page.getByRole('main');
  await expect(main).toContainText('Financiamento · Gol');
  await expect(main).toContainText(`Parcela 13 de 48, a última em ${formatDate(last)}`);
  await expect(main).toContainText('Sem data para acabar');
  await expectAccessible(page);
  await page.goto('/financeiro/titulos');
  await expect(main).toContainText('Financiamento · Gol (13/48)');

  // Editar traz o que está em vigor, e corrigir não repete a parcela.
  await page.goto(vehiclePage);
  await yearly.getByRole('button', { name: /^Editar/ }).click();
  await expect(first.getByLabel('Parcelas já pagas')).toHaveValue('12');
  await first.getByLabel('Parcelas já pagas').fill('13');
  await expect(first.getByLabel('Quanto financiou')).toHaveCount(0);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(yearly).toContainText('Parcela 14 de 48');
  await page.goto('/financeiro/titulos');
  await expect(main).toContainText('Financiamento · Gol (14/48)');
  await expect(main).not.toContainText('Financiamento · Gol (13/48)');
});
