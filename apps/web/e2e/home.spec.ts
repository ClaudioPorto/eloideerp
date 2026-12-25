import { expect, test } from '@playwright/test';
import { expectAccessible } from './accessible';

test('o site abre em português, acessível e sem rolagem horizontal', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Mais organização para quem faz acontecer.',
  );
  await expectAccessible(page);

  const nav = page.getByRole('navigation', { name: 'Principal' });
  await nav.getByRole('link', { name: 'Sobre' }).click();
  await expect(page).toHaveURL('/sobre');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'A história por trás do EloideERP',
  );
  await expectAccessible(page);

  await nav.getByRole('link', { name: 'Recursos' }).click();
  await expect(page).toHaveURL('/#recursos');
  await expect(page.getByRole('heading', { name: /^Principais recursos/ })).toBeInViewport();
});

test('a página do app é acessível e diz como instalar', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await nav.getByRole('link', { name: 'App', exact: true }).click();
  await expect(page).toHaveURL('/app');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('O EloideERP no seu celular');
  // O botão depende de já haver uma versão publicada no GitHub.
  await expect(
    page
      .getByRole('link', { name: 'Baixar para Android' })
      .or(page.getByRole('heading', { name: 'O app ainda não está disponível' })),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Como instalar' })).toBeVisible();
  await expectAccessible(page);
});
