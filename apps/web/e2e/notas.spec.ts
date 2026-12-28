import { expect, type Page, test } from '@playwright/test';
import { accessKey, invoiceHtml, invoiceXml } from '../src/lib/invoice-reader/invoice.spec-data';
import { expectAccessible } from './accessible';
import { createAccount, post } from './account';

const row = (page: Page, text: string) =>
  page.getByRole('main').getByRole('row').filter({ hasText: text });

const item = (page: Page, position: number) =>
  page.getByRole('group', { name: `Item ${position}`, exact: true });

const choose = (page: Page, name: string, mimeType: string, buffer: Buffer) =>
  page.getByLabel('Escolher arquivo').setInputFiles({ name, mimeType, buffer });

async function start(page: Page) {
  const { companyId } = await createAccount(page);
  await post(page, `companies/${companyId}/financial-categories`, {
    ...{ name: 'Mercadorias', kind: 'EXPENSE' },
  });
}

/** A nota impressa, em uma aba à parte. */
async function printed<Result>(page: Page, html: string, take: (tab: Page) => Promise<Result>) {
  const tab = await page.context().newPage();
  await tab.setViewportSize({ width: 800, height: 700 });
  await tab.setContent(html);
  const result = await take(tab);
  await tab.close();
  return result;
}

test('importa o XML, cadastra o que falta e lança as parcelas', async ({ page }) => {
  await start(page);
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') sent.push(new URL(request.url()).pathname);
  });

  await page.goto('/financeiro/notas');
  await expect(page.getByText('Nenhuma nota importada ainda')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Importar nota' }).click();
  await expectAccessible(page);
  await choose(page, 'aviso.xml', 'text/xml', Buffer.from('<resNFe/>'));
  await expect(page.getByRole('alert').filter({ hasText: 'só o resumo da nota' })).toBeVisible();
  await choose(
    page,
    'venda.xml',
    'text/xml',
    Buffer.from(invoiceXml().replaceAll('11222333000181', '12ABC34501DE35')),
  );
  await expect(page.getByRole('alert').filter({ hasText: 'ela é uma venda' })).toBeVisible();

  await choose(page, 'nota.xml', 'text/xml', Buffer.from(invoiceXml()));
  await expect(page.getByLabel('Nome do fornecedor')).toHaveValue('Atacado Fictício Ltda');
  await expect(page.getByLabel('CNPJ ou CPF, se tiver')).toHaveValue('11.222.333/0001-81');
  await expect(page.getByLabel('Total da nota (R$)')).toHaveValue('150,50');
  await item(page, 1).getByLabel('Nome no cadastro').fill('Refrigerante lata');
  await expect(item(page, 1).getByText('Entram 24 un no estoque.')).toBeVisible();
  await expect(item(page, 3).getByLabel('Tipo')).toHaveValue('SERVICE');
  await expect(page.getByLabel('Em quantas vezes?')).toHaveValue('2');
  await expect(page.getByLabel('Vencimento da 2ª parcela')).toHaveValue('2025-03-10');
  await expect(page.getByText('Cadastra o fornecedor, 2 produtos e 1 serviço.')).toBeVisible();
  await expectAccessible(page);

  // Três vezes por igual, com os vencimentos todo mês.
  await page.getByLabel('Em quantas vezes?').fill('3');
  await page.getByLabel('Valor da 1ª parcela (R$)').fill('50,00');
  await expect(page.getByText('As parcelas somam')).toBeVisible();
  await page.getByRole('button', { name: 'Dividir por igual' }).click();
  await expect(page.getByLabel('Valor da 1ª parcela (R$)')).toHaveValue('50,17');
  await expect(page.getByLabel('Vencimento da 3ª parcela')).toHaveValue('2025-04-10');
  await page.getByRole('button', { name: 'Importar nota' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nota 1234');
  await expect(page.getByText('entraram 24 un')).toBeVisible();
  await expectAccessible(page);
  // O arquivo não sai do aparelho: só o que a pessoa confirmou.
  expect(sent.filter((path) => !path.endsWith('/purchase-invoices'))).toEqual([]);
  expect(sent).toHaveLength(1);
  const address = page.url();

  await page.getByRole('link', { name: 'Refrigerante lata' }).click();
  await expect(page.getByRole('link', { name: 'Chegou na nota 1234' })).toBeVisible();
  await page.goto('/financeiro/titulos');
  await expect(row(page, 'Nota de compra 1234 (3/3)')).toContainText('50,16');
  await page.goto('/financeiro/fornecedores');
  await expect(row(page, 'Atacado Fictício Ltda')).toBeVisible();

  await page.goto('/financeiro/notas/importar');
  await choose(page, 'nota.xml', 'text/xml', Buffer.from(invoiceXml()));
  await expect(page.getByRole('alert').filter({ hasText: 'já foi importada' })).toBeVisible();
  // A nota seguinte do fornecedor já vem com o que foi escolhido na primeira.
  const next = invoiceXml({ key: accessKey('2502', 1300), issueDate: '2025-02-10' });
  await choose(page, 'outra.xml', 'text/xml', Buffer.from(next));
  await expect(page.getByLabel('Quem vendeu').locator('option:checked')).toHaveText(
    'Atacado Fictício Ltda',
  );
  await expect(item(page, 1).getByLabel('No seu cadastro').locator('option:checked')).toHaveText(
    'Refrigerante lata',
  );

  await page.goto(address);
  await page.getByRole('button', { name: 'Desfazer Nota 1234' }).click();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Desfazer a importação' }).click();
  await expect(page.getByText('A importação foi desfeita')).toBeVisible();
  await page.goto('/financeiro/notas');
  await expect(row(page, 'Nota 1234')).toContainText('Desfeita');
  await expectAccessible(page);
});

test('lê o PDF e a foto no próprio aparelho', async ({ page }) => {
  await start(page);
  const outside: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!['localhost:3000', ''].includes(url.host)) outside.push(url.href);
  });
  const expectRead = async () => {
    await expect(page.getByLabel('Nome do fornecedor')).toHaveValue('ATACADO FICTICIO LTDA', {
      timeout: 60_000,
    });
    await expect(page.getByLabel('Número, se tiver')).toHaveValue('1234');
    await expect(page.getByLabel('Data da emissão')).toHaveValue('2025-01-10');
    await expect(page.getByLabel('Total da nota (R$)')).toHaveValue('150,50');
    await expect(item(page, 2).getByLabel('Quantidade')).toHaveValue('1,5');
    await expect(page.getByLabel('Vencimento da 1ª parcela')).toHaveValue('2025-02-10');
  };

  await page.goto('/financeiro/notas/importar');
  const pdf = await printed(page, invoiceHtml(), (tab) => tab.pdf({ format: 'A4' }));
  await choose(page, 'nota.pdf', 'application/pdf', pdf);
  await expectRead();
  await page.getByRole('button', { name: 'Escolher outra nota' }).click();

  const photo = await printed(page, invoiceHtml(), async (tab) => {
    await tab.evaluate(() => (document.body.style.zoom = '3'));
    return tab.screenshot({ type: 'jpeg', quality: 80, fullPage: true });
  });
  await choose(page, 'foto.jpg', 'image/jpeg', photo);
  await expectRead();
  await expect(page.getByText('A leitura de foto pode trocar letras')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Importar nota' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nota 1234');
  await expect(page.getByText('Foto', { exact: true })).toBeVisible();
  expect(outside).toEqual([]);
});

test('digita a nota sem o arquivo e paga na hora', async ({ page }) => {
  await start(page);
  await page.goto('/financeiro/notas/importar');
  await page.getByRole('button', { name: 'Digitar a nota' }).click();
  await page.getByLabel('Nome do fornecedor').fill('Mercado Fictício');
  await page.getByLabel('Total da nota (R$)').fill('30,00');
  await item(page, 1).getByLabel('Nome no cadastro').fill('Detergente');
  await item(page, 1).getByLabel('Quantidade').fill('3');
  await item(page, 1).getByLabel('Valor total (R$)').fill('30,00');
  await page.getByText('Caixa', { exact: true }).last().click();
  await page.getByRole('button', { name: 'Novo caixa' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Gaveta');
  await page.getByLabel('Saldo inicial (R$)').fill('100,00');
  await page.getByRole('button', { name: 'Cadastrar', exact: true }).click();
  await expect(page.getByLabel('Qual caixa?').locator('option:checked')).toHaveText('Gaveta');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Importar nota' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nota sem número');
  await page.getByRole('link', { name: 'Ver no Financeiro' }).click();
  await expect(row(page, 'Nota de compra')).toContainText('30,00');
});
