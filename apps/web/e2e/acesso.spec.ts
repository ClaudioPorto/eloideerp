import { randomInt, randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';

const MAILPIT = 'http://localhost:8025/api/v1';

// Cada teste usa um IP próprio para não disputar o limite de tentativas com os outros.
test.beforeEach(async ({ context }) => {
  const ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  await context.setExtraHTTPHeaders({ 'X-Forwarded-For': ip });
});

/** Lê na caixa de teste o link que aponta para `path`. */
async function mailLink(request: APIRequestContext, email: string, path: string): Promise<string> {
  let link = '';
  await expect(async () => {
    const list = await request.get(`${MAILPIT}/search`, { params: { query: `to:"${email}"` } });
    const { messages } = (await list.json()) as { messages: { ID: string }[] };
    for (const { ID } of messages) {
      const message = await request.get(`${MAILPIT}/message/${ID}`);
      const { Text } = (await message.json()) as { Text: string };
      link ||= Text.match(new RegExp(`http://localhost:3000${path}\\?token=\\S+`))?.[0] ?? '';
    }
    expect(link).not.toBe('');
  }).toPass({ timeout: 10_000 });
  return link;
}

async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test('conta, empresa, saída e nova senha', async ({ page, request }) => {
  const email = `e2e-${randomUUID()}@example.com`;

  await page.goto('/');
  await page.getByRole('link', { name: 'Criar conta' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Criar conta');
  await expectNoOverflow(page);
  await page.getByLabel('Nome').fill('Pessoa de Teste');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('primeira-senha-1');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText('Enviamos um e-mail');

  await page.goto('/entrar');
  await signIn(page, email, 'primeira-senha-1');
  await expect(page.getByRole('alert').filter({ hasText: 'Confirme seu e-mail' })).toBeVisible();

  await page.goto(await mailLink(request, email, '/confirmar-email'));
  await expectNoOverflow(page);
  await page.getByRole('button', { name: 'Confirmar e-mail' }).click();
  await page.getByRole('status').getByRole('link', { name: 'Entrar' }).click();

  await signIn(page, email, 'primeira-senha-1');
  await expect(page).toHaveURL('/cadastrar-empresa');
  await expectNoOverflow(page);
  await page.getByLabel('CNPJ').fill('12.abc.345/01de-36');
  await page.getByLabel('Nome empresarial').fill('Empresa Fictícia');
  await page.getByLabel('MEI desde').fill('2024-03-15');
  await page.getByLabel('Nome fantasia').fill('Loja Fictícia');
  await page.getByRole('button', { name: 'Cadastrar empresa' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'CNPJ inválido' })).toBeVisible();
  await page.getByLabel('CNPJ').fill('12.abc.345/01de-35');
  await page.getByRole('button', { name: 'Cadastrar empresa' }).click();

  await expect(page).toHaveURL('/painel');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Olá, Pessoa de Teste');
  await expect(page.getByText('Loja Fictícia')).toBeVisible();
  await expect(page.getByText('CNPJ 12.ABC.345/01DE-35')).toBeVisible();
  await expect(page.getByText('MEI desde 15/03/2024')).toBeVisible();
  await expectNoOverflow(page);
  expect(await page.evaluate(() => document.cookie)).toBe('');

  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page).toHaveURL('/entrar');
  await page.goto('/painel');
  await expect(page).toHaveURL('/entrar');

  await page.getByRole('link', { name: 'Esqueci minha senha' }).click();
  await page.getByLabel('E-mail da conta').fill(email);
  await page.getByRole('button', { name: 'Enviar link' }).click();
  await expect(page.getByRole('status')).toContainText('Se houver uma conta');

  await page.goto(await mailLink(request, email, '/redefinir-senha'));
  await expectNoOverflow(page);
  await page.getByLabel('Nova senha').fill('segunda-senha-2');
  await page.getByRole('button', { name: 'Salvar nova senha' }).click();
  await page.getByRole('status').getByRole('link', { name: 'Entrar' }).click();

  await signIn(page, email, 'primeira-senha-1');
  await expect(page.getByRole('alert').filter({ hasText: 'incorretos' })).toBeVisible();
  await signIn(page, email, 'segunda-senha-2');
  await expect(page).toHaveURL('/painel');
});

test('link inválido mostra erro em português', async ({ page }) => {
  await page.goto('/confirmar-email?token=inventado');
  await page.getByRole('button', { name: 'Confirmar e-mail' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'não é válido' })).toBeVisible();
});

test('outro site não pode exibir as telas em um quadro', async ({ request }) => {
  const response = await request.get('/entrar');
  expect(response.headers()['x-frame-options']).toBe('DENY');
});
