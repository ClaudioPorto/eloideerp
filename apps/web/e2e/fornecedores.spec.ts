import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { expectAccessible } from './accessible';
import { createAccount, post } from './account';

test('compara os fornecedores por preço e qualidade', async ({ page }) => {
  const { companyId } = await createAccount(page);
  const base = `companies/${companyId}`;
  for (const name of ['Posto Avenida', 'Posto do Bairro']) {
    await post(page, `${base}/contacts`, { name, isSupplier: true });
  }
  const fuel = { kind: 'PRODUCT', forSale: false, name: 'Gasolina comum', unit: 'LITER' };
  const { id } = (await post(page, `${base}/products`, { ...fuel, minStock: '20' })) as {
    id: string;
  };
  const count = { id: randomUUID(), kind: 'COUNT', quantity: '5' };
  await post(page, `${base}/products/${id}/stock-movements`, count);

  // Cada um com o seu preço e a sua nota. O primeiro vira o principal.
  await page.goto(`/vendas/produtos/${id}`);
  const offers = page.getByRole('region', { name: 'Fornecedores' });
  for (const [name, price, quality] of [
    ['Posto Avenida', '6,49', '5, Ótima'],
    ['Posto do Bairro', '6,19', '2, Regular'],
  ] as const) {
    await page.getByRole('button', { name: 'Adicionar fornecedor' }).click();
    await page.getByLabel('Fornecedor', { exact: true }).selectOption(name);
    await page.getByText('Por litro').click();
    await page.getByLabel('Preço de cada litro em reais, se souber').fill(price);
    await page.getByLabel('Que nota você dá à qualidade').selectOption(quality);
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(offers.getByRole('heading', { name })).toBeVisible();
  }

  // O mais barato pode ter qualidade menor: a pessoa vê os dois e escolhe o que pesa mais.
  const ranked = offers.getByRole('listitem');
  await expect(ranked.first()).toContainText('Posto do Bairro');
  await expect(ranked.last()).toContainText('R$ 0,30 a mais por L');
  await expectAccessible(page);
  await offers.locator('label', { hasText: 'Melhor qualidade' }).click();
  await expect(ranked.first()).toContainText('Posto Avenida');
  // Espera a troca de cor terminar: no meio dela, o contraste medido não é o da tela.
  const buttons = ranked.getByRole('link', { name: /^Comprar dele/ });
  await expect(buttons.first()).toHaveCSS('background-color', 'rgb(166, 79, 62)');
  await expect(buttons.last()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expectAccessible(page);

  await page.goto('/vendas/compras/comparar');
  const compared = page.getByRole('row').filter({ hasText: 'Gasolina comum' });
  await expect(compared).toContainText('R$ 6,19 por L');
  await expect(compared).toContainText('R$ 0,30 a mais por L');
  await expectAccessible(page);
  await compared.getByRole('link', { name: 'Comparar Gasolina comum' }).click();

  // O pedido já vem com o item, com quanto falta e com o aviso de quem vende mais barato.
  await offers.getByRole('link', { name: 'Comprar dele: Posto Avenida' }).click();
  await expect(page.getByLabel('Fornecedor, se quiser')).toHaveValue(/.+/);
  await expect(page.getByLabel('Produto ou insumo')).toHaveValue(id);
  await expect(page.getByLabel('Quantidade')).toHaveValue('35');
  await expect(page.getByText('Posto do Bairro vende mais barato: R$ 6,19 por L')).toBeVisible();
  await expectAccessible(page);

  // O foco muda para quem vai cada item sugerido, sem mudar o principal.
  await page.goto('/vendas/compras');
  const focus = page.getByRole('navigation', { name: 'O que pesa mais nesta compra?' });
  const check = (name: string) =>
    expect(page.getByRole('link', { name: `Conferir o pedido de ${name}` })).toBeVisible();
  await check('Posto Avenida');
  await focus.getByRole('link', { name: 'Menor preço' }).click();
  await check('Posto do Bairro');
  await expectAccessible(page);
  await focus.getByRole('link', { name: 'Melhor qualidade' }).click();
  await check('Posto Avenida');
  await focus.getByRole('link', { name: 'Menor preço' }).click();
  await page.getByRole('link', { name: 'Conferir o pedido de Posto do Bairro' }).click();
  await expect(page.getByLabel('Quantidade')).toHaveValue('35');
});
