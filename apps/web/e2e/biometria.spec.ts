import { expect, type Page, test } from '@playwright/test';
import { expectAccessible } from './accessible';
import { createAccount, PASSWORD } from './account';

/** Leitor de digital de mentira: guarda a chave e confirma ou recusa como o teste mandar. */
async function fingerprintReader(page: Page) {
  const client = await page.context().newCDPSession(page);
  await client.send('WebAuthn.enable');
  const { authenticatorId } = await client.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return {
    recognize: (isUserVerified: boolean) =>
      client.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified }),
  };
}

test('lembra o e-mail e entra com biometria', async ({ page, context }) => {
  const reader = await fingerprintReader(page);
  const { email } = await createAccount(page);
  await context.clearCookies();

  const biometrics = page.getByRole('button', { name: 'Usar digital, rosto ou PIN' });
  const offer = page.getByRole('heading', { name: 'Entre sem digitar a senha' });
  const signIn = async (remember: boolean) => {
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Lembrar de mim neste aparelho').setChecked(remember);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page).toHaveURL('/painel');
  };
  const signOut = async () => {
    await page.goto('/conta');
    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await expect(page).toHaveURL('/entrar');
  };

  // Em aparelho emprestado, nada fica lembrado nem é oferecido.
  await page.goto('/entrar');
  await signIn(false);
  await expect(page.getByText('Termine o cadastro da sua empresa')).toBeVisible();
  await expect(offer).toBeHidden();
  await signOut();
  await expect(page.getByLabel('E-mail')).toHaveValue('');
  await expect(biometrics).toBeHidden();

  await signIn(true);
  await expect(offer).toBeVisible();
  await expectAccessible(page);
  await reader.recognize(false);
  await page.getByRole('button', { name: 'Ativar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'não foi feita' })).toBeVisible();
  await reader.recognize(true);
  await page.getByRole('button', { name: 'Ativar' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Pronto' })).toBeVisible();
  await signOut();

  await expect(page.getByLabel('E-mail')).toHaveValue(email);
  await expectAccessible(page);
  await biometrics.click();
  await expect(page).toHaveURL('/painel');
  await expect(offer).toBeHidden();

  // Removido na conta, o aparelho volta a pedir a senha.
  await page.goto('/conta');
  await expect(page.getByText(/^Ativado em/)).toBeVisible();
  await page.getByRole('button', { name: /^Remover/ }).click();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirmar remoção' }).click();
  await expect(page.getByText(/^Ativado em/)).toBeHidden();
  await signOut();
  await expect(biometrics).toBeHidden();
  await page.evaluate(() => localStorage.setItem('eloide.biometria', 'ativa'));
  await page.reload();
  await biometrics.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Entre com a senha' })).toBeVisible();
  await expect(biometrics).toBeHidden();
});
