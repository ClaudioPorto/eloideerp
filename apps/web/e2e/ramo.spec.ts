import { expect, test } from '@playwright/test';
import { expectAccessible } from './accessible';
import { createAccount } from './account';

test('ramo: o menu mostra só o que a empresa usa', async ({ page }) => {
  await createAccount(page);
  const isPhone = page.viewportSize()!.width < 1024;
  const menu = page.getByRole('navigation', { name: 'Principal' });
  const agenda = page
    .getByRole(isPhone ? 'banner' : 'navigation')
    .getByRole('link', { name: 'Agenda', exact: true });

  // Sem o ramo, tudo aparece, e o painel pede para informar.
  await page.goto('/painel');
  await expect(menu.getByRole('link', { name: 'Estoque' })).toBeVisible();
  await expect(page.getByText(/Falta o que a empresa faz/)).toBeVisible();
  await page.goto('/empresa');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Empresa');
  await expect(page.getByText('Nenhuma atividade informada')).toBeVisible();
  await expectAccessible(page);

  // Nos testes, a consulta externa fica desligada.
  await page.getByRole('button', { name: 'Buscar pelo CNPJ' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'não respondeu' })).toBeVisible();

  const add = async (query: string, name: string) => {
    await page.getByLabel('Incluir uma atividade').fill(query);
    await page.getByRole('button', { name: 'Procurar' }).click();
    await page.getByRole('group', { name: 'Atividades encontradas' }).getByText(name).click();
    await expect(page.getByRole('status').filter({ hasText: 'Atividade incluída' })).toBeVisible();
  };
  await add('salao de beleza', 'Cabeleireiros');
  const vehicles = page.getByRole('checkbox', { name: 'Veículos', exact: true });
  const appointments = page.getByRole('checkbox', { name: 'Agenda' });
  await expect(vehicles).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Turnos' })).toBeDisabled();
  await expect(appointments).toBeChecked();
  await expect(agenda).toBeVisible();
  await expectAccessible(page);

  await page.goto('/vendas/veiculos');
  await expect(page.getByText('Esta parte está desligada')).toBeVisible();
  await page.goto('/busca?q=veiculos');
  await expect(page.getByText('Nada encontrado')).toBeVisible();

  // Somar um frete traz os veículos; a escolha da pessoa vale mais que o ramo.
  await page.goto('/empresa');
  await add('frete', 'Transporte rodoviário de carga, exceto produtos perigosos e mudanças, mun');
  await expect(vehicles).toBeChecked();
  await appointments.click();
  await expect(appointments).not.toBeChecked();
  await expect(agenda).toBeHidden();
  await page.getByRole('button', { name: /^Tornar principal/ }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Principal' })).toContainText(
    'Transporte',
  );
  await page.reload();
  await expect(appointments).not.toBeChecked();
  await page.goto('/vendas/veiculos');
  await expect(page.getByRole('button', { name: /veículo/i }).first()).toBeVisible();
});
