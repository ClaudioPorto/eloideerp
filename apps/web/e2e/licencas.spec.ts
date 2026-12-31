import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { createAccount } from './account';
import { expectAccessible } from './accessible';

const API_DIR = new URL('../../api/', import.meta.url);

/** Sem as chaves do Stripe, como nos testes automáticos, a cobrança fica desligada. */
test('quem administra o EloideERP cuida das licenças', async ({ page, browser }) => {
  const { email } = await createAccount(page);
  expect((await page.goto('/admin'))?.status()).toBe(404);
  await page.goto('/conta');
  await expect(page.getByRole('link', { name: 'Abrir a administração' })).toBeHidden();
  await page.getByRole('link', { name: 'Ver planos e assinatura' }).click();
  await expect(page.getByText(/^Teste grátis até/)).toBeVisible();
  await expect(page.getByText('Ainda não há planos à venda.')).toBeVisible();
  await expectAccessible(page);

  execFileSync('node', ['scripts/grant-admin.ts', '--email', email], { cwd: API_DIR });
  const context = await browser.newContext({ viewport: page.viewportSize() });
  const customerPage = await context.newPage();
  const customer = await createAccount(customerPage);

  await page.goto('/conta');
  await page.getByRole('link', { name: 'Abrir a administração' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Clientes do EloideERP');
  await page.getByRole('searchbox').fill(customer.email);
  await expect(page.getByText('Mostrando 1 a 1 de 1 registro')).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('link', { name: 'Ver Empresa Fictícia' }).click();
  await page.getByRole('button', { name: 'Mudar a licença de Empresa Fictícia' }).click();
  await page.getByLabel('Fiscal').uncheck();
  await page.getByLabel('Último dia').fill('2090-12-31');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('31/12/2090').first()).toBeVisible();
  await expect(page.getByText('Licença manual')).toBeVisible();
  await expectAccessible(page);
  await customerPage.goto('/fiscal');
  await expect(customerPage.getByText('Seu contrato não inclui esta área.')).toBeVisible();

  await page.getByRole('button', { name: 'Encerrar a licença de Empresa Fictícia' }).click();
  await page.getByRole('button', { name: 'Confirmar encerramento' }).click();
  await expect(page.getByText('Sem acesso')).toBeVisible();
  await customerPage.goto('/painel');
  await expect(customerPage).toHaveURL('/sem-contrato');
  await customerPage.getByRole('link', { name: 'Ver planos e assinatura' }).click();
  await expect(customerPage.getByRole('heading', { level: 1 })).toHaveText('Assinatura');
  await context.close();

  await page.getByRole('link', { name: 'Planos e teste grátis' }).click();
  await expect(page.getByText('sem informar cartão')).toBeVisible();
  await page.getByRole('button', { name: 'Novo plano' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Plano Fictício');
  await page.getByLabel('Preço (R$)').fill('49,90');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('A cobrança ainda não foi configurada.')).toBeVisible();
});
