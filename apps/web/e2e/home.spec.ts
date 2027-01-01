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

/** Sem as chaves do Stripe, como nos testes automáticos, não há plano à venda: só o teste grátis. */
test('a página de planos mostra o teste grátis, sem anunciar preço que não existe', async ({
  page,
}) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await nav.getByRole('link', { name: 'Planos' }).click();
  await expect(page).toHaveURL('/planos');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Planos feitos para o MEI');
  await expect(page.getByText('por 90 dias')).toBeVisible();
  await expect(page.getByText('Os planos pagos ainda não estão à venda.')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Escolher plano/ })).toBeHidden();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Começar grátis: Teste grátis' }).click();
  await expect(page).toHaveURL('/cadastro');
});

test('a página do app é acessível e diz como instalar', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await nav.getByRole('link', { name: 'App', exact: true }).click();
  await expect(page).toHaveURL('/app');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('O EloideERP no seu celular');
  // O botão depende de já haver uma versão publicada no GitHub.
  for (const app of ['EloideERP', 'oMotora']) {
    await expect(
      page
        .getByRole('link', { name: `Baixar o ${app}`, exact: true })
        .or(page.getByRole('heading', { name: `O ${app} ainda não está disponível` })),
    ).toBeVisible();
  }
  await page.getByRole('link', { name: 'Você trabalha dirigindo?' }).click();
  await expect(page).toHaveURL('/app#omotora');
  await expect(page.getByRole('heading', { name: 'Como instalar' })).toBeVisible();
  await expectAccessible(page);
});
