import { expect, test } from '@playwright/test';
import { expectAccessible } from './accessible';
import { createAccount } from './account';

test('marca várias DAS como pagas de uma vez e desfaz', async ({ page }) => {
  await createAccount(page);
  await page.goto('/fiscal/obrigacoes');
  const row = (name: string) => page.getByRole('row').filter({ hasText: name });
  const selection = page.getByRole('group', { name: 'Seleção' });
  const status = selection.getByRole('status');

  // A empresa é MEI desde março de 2024: são 10 DAS naquele ano.
  await page.getByRole('combobox', { name: 'Ano' }).selectOption('2024');
  await page.getByRole('combobox', { name: 'Tipo' }).selectOption('DAS');
  await expect(row('DAS de março de 2024')).toContainText('Vencida, sem registro');
  await expect(status).toHaveText('Nenhuma selecionada');
  await expectAccessible(page);

  await page.getByRole('checkbox', { name: 'Selecionar DAS de março de 2024' }).check();
  await page.getByRole('checkbox', { name: 'Selecionar DAS de abril de 2024' }).check();
  await expect(status).toHaveText('2 selecionadas');
  await expectAccessible(page);
  await selection.getByRole('button', { name: 'Marcar 2 como pagas' }).click();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  // Cada uma fica com o dia do seu vencimento. O dia 20/04/2024 foi sábado.
  await expect(row('DAS de março de 2024')).toContainText('Registrada');
  await expect(row('DAS de abril de 2024').getByText('20/05/2024')).toHaveCount(2);
  await expect(status).toHaveText('Nenhuma selecionada');

  // O filtro esconde o que não será mudado.
  await page.getByRole('combobox', { name: 'Situação' }).selectOption('PAST_DUE');
  await selection.getByRole('checkbox', { name: 'Selecionar esta página' }).check();
  await selection.getByRole('button', { name: 'Marcar 8 como pagas' }).click();
  await page.getByLabel('Em que dia?').selectOption('Todas no mesmo dia');
  await page.getByLabel('Dia', { exact: true }).fill('2025-02-03');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Nada encontrado.')).toBeVisible();

  await page.getByRole('combobox', { name: 'Situação' }).selectOption('DONE');
  await expect(row('DAS de dezembro de 2024')).toContainText('03/02/2025');
  await selection.getByRole('checkbox', { name: 'Selecionar esta página' }).check();
  await selection.getByRole('button', { name: 'Desfazer 10 registros' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Nada encontrado.')).toBeVisible();

  // Sem filtro, a lista passa de uma página, e dá para escolher todas.
  await page.getByRole('button', { name: 'Limpar a busca e os filtros' }).click();
  await selection.getByRole('checkbox', { name: 'Selecionar esta página' }).check();
  await expect(status).toHaveText('10 selecionadas');
  await selection.getByRole('button', { name: /^Selecionar todas as \d+ da lista$/ }).click();
  await expect(selection.getByRole('button', { name: /como pagas ou entregues$/ })).toBeVisible();
});
