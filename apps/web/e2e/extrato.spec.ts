import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { NUBANK_CSV, statementOfx } from '../src/lib/statement-reader/statement.spec-data';
import { expectAccessible } from './accessible';
import { createAccount, post } from './account';

const row = (page: Page, text: string) =>
  page.getByRole('main').getByRole('row').filter({ hasText: text });

const choose = (page: Page, name: string, text: string) =>
  page
    .getByLabel('Arquivo do banco')
    .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });

test('importa o extrato, confirma o que já existe e registra o que falta', async ({ page }) => {
  const { companyId } = await createAccount(page);
  await page.goto('/financeiro/extrato');
  await expect(page.getByText('Primeiro, cadastre a conta do banco')).toBeVisible();
  await expectAccessible(page);

  const create = async (resource: string, data: object) =>
    ((await post(page, `companies/${companyId}/${resource}`, data)) as { id: string }).id;
  const account = { openingBalance: '1100', openingDate: '2025-01-01' };
  const accountId = await create('financial-accounts', {
    ...{ ...account, name: 'Banco Fictício', kind: 'CHECKING' },
  });
  await create('financial-accounts', { ...account, name: 'Caixa', kind: 'CASH' });
  const categoryId = await create('financial-categories', { name: 'Corridas', kind: 'INCOME' });
  const costs = await create('financial-categories', { name: 'Combustível', kind: 'EXPENSE' });
  await create('financial-entries', {
    ...{ id: randomUUID(), accountId, categoryId, amount: '350', description: 'Corrida longa' },
    ...{ competenceDate: '2025-01-14', paymentDate: '2025-01-14' },
  });
  await create('financial-titles', {
    ...{ id: randomUUID(), categoryId: costs, amount: '15', description: 'Internet' },
    ...{ competenceDate: '2025-01-18', dueDate: '2025-01-18' },
  });

  await page.reload();
  await expect(page.getByText('Nenhum extrato importado nesta conta')).toBeVisible();
  await page.getByRole('button', { name: 'Importar extrato' }).click();
  await page.getByText('Onde achar no seu banco').click();
  await expect(page.getByText('Ir para extrato > Salvar em outros formatos')).toBeVisible();
  await expectAccessible(page);
  await choose(page, 'extrato.pdf', '%PDF-1.4');
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'O PDF ainda não serve' })).toBeVisible();
  const more = `<STMTTRN><DTPOSTED>20250119<TRNAMT>-15.00<MEMO>Débito automático</STMTTRN>
<STMTTRN><DTPOSTED>20250120<TRNAMT>-200.00<MEMO>Saque</STMTTRN></BANKTRANLIST>`;
  const ofx = statementOfx().replace('</BANKTRANLIST>', more);
  await choose(page, 'extrato.ofx', ofx.replace('1329.50', '1114.50'));
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(page.getByText('Extrato importado: 4 movimentos novos.')).toBeVisible();
  await expect(page.getByText('Diferença de R$ 335,50')).toBeVisible();
  await expect(row(page, 'CLIENTE FICTÍCIO')).toContainText('Corrida longa, 14/01/2025');
  await expect(row(page, 'Débito automático')).toContainText('Internet, vence em 18/01/2025');
  await expectAccessible(page);

  await row(page, 'CLIENTE FICTÍCIO').getByRole('button', { name: 'Confirmar' }).click();
  await expect(row(page, 'CLIENTE FICTÍCIO')).toHaveCount(0);

  const answer = async (text: string, fill: () => Promise<void>) => {
    await row(page, text).getByRole('button', { name: 'Dizer o que foi' }).click();
    await fill();
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(row(page, text)).toHaveCount(0);
  };
  await answer('POSTO FICTÍCIO', () => page.getByLabel('Descrição', { exact: true }).fill('Posto'));
  await answer('Débito automático', () =>
    expect(page.getByText('Fica como paga em 19/01/2025.')).toBeVisible(),
  );
  await answer('Saque', async () => {
    await page.getByText('Entre minhas contas').click();
    await expect(page.getByLabel('Para qual conta foi?').locator('option:checked')).toHaveText(
      'Caixa',
    );
  });
  await expect(page.getByText('Tudo conferido. Importe o próximo')).toBeVisible();
  await expect(page.getByText('Igual ao do banco')).toBeVisible();

  // O mesmo mês de novo não repete nada.
  await page.getByRole('button', { name: 'Importar extrato' }).click();
  await choose(page, 'extrato.ofx', ofx);
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(page.getByText('Nada de novo neste extrato. 4 já estavam aqui.')).toBeVisible();

  await page.goto(`/financeiro/extrato?conta=${accountId}&mes=2025-01`);
  await expect(row(page, 'POSTO FICTÍCIO')).toContainText('Conferido');
  await row(page, 'POSTO FICTÍCIO').getByRole('button', { name: 'Desfazer' }).click();
  await page.getByRole('button', { name: 'Desfazer a conferência' }).click();
  await expect(row(page, 'POSTO FICTÍCIO')).toContainText('Parece ser');
  await expectAccessible(page);

  await page.goto('/financeiro?mes=2025-01');
  await expect(row(page, 'Posto')).toContainText('120,50');
  await page.goto('/financeiro/titulos?mes=2025-01');
  await expect(row(page, 'Internet')).toContainText('Quitado');
});

test('confirma várias sugestões de uma vez e apaga o extrato', async ({ page }) => {
  const { companyId } = await createAccount(page);
  const create = async (resource: string, data: object) =>
    ((await post(page, `companies/${companyId}/${resource}`, data)) as { id: string }).id;
  const accountId = await create('financial-accounts', {
    ...{ name: 'Banco Fictício', kind: 'CHECKING', openingBalance: '0', openingDate: '2025-01-01' },
  });
  for (const [kind, amount, date] of [
    ['INCOME', '350', '2025-01-15'],
    ['EXPENSE', '120.50', '2025-01-16'],
  ]) {
    const categoryId = await create('financial-categories', { name: `Geral ${kind}`, kind });
    await create('financial-entries', {
      ...{ id: randomUUID(), accountId, categoryId, amount, description: 'Registro' },
      ...{ competenceDate: date, paymentDate: date },
    });
  }
  await page.goto('/financeiro/extrato');
  await page.getByRole('button', { name: 'Importar extrato' }).click();
  await choose(page, 'NU_000.csv', NUBANK_CSV);
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar 2 sugestões' }).click();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Está certo, confirmar' }).click();
  await expect(page.getByText('Tudo conferido. Importe o próximo')).toBeVisible();
  await page.getByRole('button', { name: 'Apagar extrato' }).click();
  await page.getByRole('button', { name: 'Apagar', exact: true }).click();
  await expect(page.getByText('Nenhum extrato importado nesta conta')).toBeVisible();
});
