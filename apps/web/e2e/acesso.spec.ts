import { execFileSync } from 'node:child_process';
import { randomInt, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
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

/** Sem rolagem horizontal e sem falhas detectáveis das regras WCAG A e AA, contraste incluído. */
async function expectAccessible(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
}

const API_DIR = resolve(import.meta.dirname, '../../api');

/** Roda o comando de contrato como quem opera o sistema, no banco local. */
const setContract = (email: string, ...options: string[]) =>
  execFileSync('node', ['scripts/set-contract.ts', '--email', email, ...options], {
    cwd: API_DIR,
    encoding: 'utf8',
  });

/** Faz o prazo do contrato já ter passado. Não há comando para isso fora dos testes. */
const expireContract = (email: string) =>
  execFileSync('node', ['test/expire-contract.ts', email], { cwd: API_DIR });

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
  await expectAccessible(page);
  await page.getByLabel('Nome').fill('Pessoa de Teste');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('primeira-senha-1');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText('Enviamos um e-mail');

  await page.goto('/entrar');
  await signIn(page, email, 'primeira-senha-1');
  await expect(page.getByRole('alert').filter({ hasText: 'Confirme seu e-mail' })).toBeVisible();

  await page.goto(await mailLink(request, email, '/confirmar-email'));
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirmar e-mail' }).click();
  await page.getByRole('status').getByRole('link', { name: 'Entrar' }).click();

  await signIn(page, email, 'primeira-senha-1');
  await expect(page).toHaveURL('/cadastrar-empresa');
  await expectAccessible(page);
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
  await expect(page.getByText('Seu painel ainda está vazio')).toBeVisible();
  await expectAccessible(page);
  expect(await page.evaluate(() => document.cookie)).toBe('');

  // A navegação funciona só com o teclado, a partir do topo da página.
  await page.reload();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Ir para o conteúdo' })).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Cadastrar contas e categorias' })).toBeFocused();
  await page.getByRole('link', { name: 'Empresa', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/empresa');
  const content = page.getByRole('main');
  await expect(content.getByText('Loja Fictícia')).toBeVisible();
  await expect(content.getByText('12.ABC.345/01DE-35')).toBeVisible();
  await expect(content.getByText('Desde 15/03/2024')).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await expect(nav.getByRole('link', { name: 'Empresa' })).toHaveAttribute('aria-current', 'page');
  await expectAccessible(page);

  await nav.getByRole('link', { name: 'Financeiro' }).click();
  await expect(page).toHaveURL('/financeiro');
  await expect(page.getByText('Nenhum lançamento neste mês.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Contas e categorias' }).click();
  await expect(page).toHaveURL('/financeiro/cadastros');
  await expect(page.getByText('Nenhuma conta ainda')).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar conta' }).click();
  await page.getByLabel('Nome').fill('Banco Fictício');
  await page.getByLabel('Tipo').selectOption('Conta-corrente');
  await page.getByLabel('Saldo inicial (R$)').fill('10.50');
  await page.getByLabel('Data do saldo inicial').fill('2025-01-31');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Informe o saldo' })).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('Saldo inicial (R$)').fill('1.234,56');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Saldo inicial de R$ 1.234,56 em 31/01/2025')).toBeVisible();
  await page.getByRole('button', { name: 'Renomear Banco Fictício' }).click();
  await page.getByLabel('Novo nome').fill('Banco Novo');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Arquivar Banco Novo' }).click();
  await expect(page.getByRole('button', { name: 'Reativar Banco Novo' })).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar categoria' }).click();
  await page.getByRole('textbox', { name: 'Nome' }).fill('Vendas');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('heading', { name: 'Vendas' })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Reativar Banco Novo' }).click();
  await expect(page.getByRole('button', { name: 'Arquivar Banco Novo' })).toBeVisible();
  await page.getByRole('link', { name: 'Voltar aos lançamentos' }).click();
  await page.getByRole('button', { name: 'Adicionar lançamento' }).click();
  await page.getByLabel('Descrição').fill('Primeira venda');
  await page.getByLabel('Valor (R$)').fill('99,90');
  await page.getByLabel('Data da venda ou da compra').fill('2025-02-01');
  await expectAccessible(page);
  // A resposta se perde na primeira tentativa; a segunda não pode duplicar o lançamento.
  await page.route('**/financial-entries', async (route) => {
    await route.fetch();
    await route.abort();
  });
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Sem conexão' })).toBeVisible();
  await page.unroute('**/financial-entries');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('heading', { name: 'Primeira venda' })).toHaveCount(1);
  await expect(page.getByText('Venda em 01/02/2025')).toBeVisible();
  const received = page.getByText('Recebido', { exact: true }).locator('..');
  await expect(received).toContainText('R$ 99,90');
  await page.getByRole('button', { name: 'Estornar Primeira venda' }).click();
  await page.getByLabel('Motivo do estorno').fill('Teste');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirmar estorno' }).click();
  await expect(page.getByText('Motivo: Teste')).toBeVisible();
  await expect(received).toContainText('R$ 0,00');
  await expectAccessible(page);

  // O fluxo do mês da conta: o lançamento estornado não muda o saldo.
  await page.getByRole('link', { name: 'Fluxo de caixa' }).click();
  await expect(page).toHaveURL('/financeiro/fluxo');
  const closing = page.getByText('Saldo final', { exact: true }).locator('..');
  await expect(closing).toContainText('R$ 1.234,56');
  await expectAccessible(page);
  await page.goto('/financeiro/fluxo?mes=2024-12');
  await expect(page.getByText('Nenhuma conta tinha saldo inicial até este mês.')).toBeVisible();
  await page.getByRole('link', { name: 'Voltar aos lançamentos' }).click();

  await page.getByRole('link', { name: 'A pagar e a receber' }).click();
  await expect(page).toHaveURL('/financeiro/titulos');
  await expect(page.getByText('Nada em aberto.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Adicionar valor a pagar ou a receber' }).click();
  await page.getByLabel('Descrição').fill('Encomenda');
  await page.getByLabel('Valor (R$)').fill('100,10');
  await page.getByLabel('Vencimento').fill('2025-02-10');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Venceu em 10/02/2025')).toBeVisible();
  const missing = page.getByText('Falta receber', { exact: true }).locator('..');
  await expect(missing).toContainText('R$ 100,10');
  await page.getByRole('button', { name: 'Registrar recebimento de Encomenda' }).click();
  await expect(page.getByLabel('Valor (R$)')).toHaveValue('100,10');
  await page.getByLabel('Valor (R$)').fill('40');
  await expectAccessible(page);
  // Também aqui a resposta se perde, e a segunda tentativa não pode baixar de novo.
  await page.route('**/settlements', async (route) => {
    await route.fetch();
    await route.abort();
  });
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Sem conexão' })).toBeVisible();
  await page.unroute('**/settlements');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Ainda em aberto: R$ 60,10')).toBeVisible();
  await expect(missing).toContainText('R$ 60,10');
  // O resultado conta a venda inteira, mesmo recebida só em parte.
  await page.goto('/financeiro/resultado');
  await expect(page.getByText('Vendas', { exact: true }).locator('..')).toContainText('R$ 100,10');
  await expectAccessible(page);
  await page.goto('/financeiro/resultado?mes=2024-01');
  await expect(page.getByText('Nenhuma receita ou despesa neste mês.')).toBeVisible();
  // O painel junta os mesmos números: 1.234,56 da conta mais 40,00 recebidos.
  await page.goto('/painel');
  const figure = (label: string) => page.getByText(label, { exact: true }).locator('..');
  await expect(figure('Saldo das contas')).toContainText('R$ 1.274,56');
  await expect(figure('Recebido')).toContainText('R$ 40,00');
  await expect(figure('Resultado')).toContainText('R$ 100,10');
  await expect(figure('Falta receber')).toContainText('R$ 60,10');
  await expect(page.getByText('Venceu em 10/02/2025')).toBeVisible();
  await expectAccessible(page);
  // Para o imposto, a venda conta depois que a categoria é classificada.
  await nav.getByRole('link', { name: 'Fiscal' }).click();
  await expect(page).toHaveURL('/fiscal');
  await expect(page.getByText('R$ 100,10 ainda não entraram na conta')).toBeVisible();
  await expect(figure('Receita bruta do ano')).toContainText('R$ 0,00');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Classificar Vendas' }).click();
  await page.getByLabel('Como esta receita conta').selectOption('Comércio');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(figure('Receita bruta do ano')).toContainText('R$ 100,10');
  await expect(page.getByText('ainda não entraram na conta')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Mudar classificação de Vendas' })).toBeVisible();
  await expect(page.getByText(/Você usou 0,\d% do limite/)).toBeVisible();
  await expectAccessible(page);
  // Uma venda acima do limite de R$ 81.000,00 de 2025 mostra a conta e o que fazer.
  await page.goto('/financeiro/titulos');
  await page.getByRole('button', { name: 'Adicionar valor a pagar ou a receber' }).click();
  await page.getByLabel('Descrição').fill('Venda grande');
  await page.getByLabel('Valor (R$)').fill('81.000,01');
  await page.getByLabel('Data da venda ou da compra').fill('2025-03-10');
  await page.getByLabel('Vencimento').fill('2025-03-10');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('heading', { name: 'Venda grande' })).toBeVisible();
  await page.goto('/fiscal?ano=2025');
  await page.getByRole('button', { name: 'Classificar Vendas' }).click();
  await page.getByLabel('Como esta receita conta').selectOption('Comércio');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Você passou do limite do MEI em R$ 0,01')).toBeVisible();
  await expectAccessible(page);
  // A declaração de 2025 vence em 2026 e usa os valores classificados.
  await page.getByRole('link', { name: 'Obrigações e declaração anual' }).click();
  await expect(page).toHaveURL('/fiscal/obrigacoes');
  await page.goto('/fiscal/obrigacoes?ano=2026');
  await expect(figure('Comércio e indústria')).toContainText('R$ 81.000,01');
  await expectAccessible(page);
  const das = page.getByRole('listitem').filter({ hasText: 'DAS de dezembro de 2025' });
  await expect(das).toContainText('Venceu em 20/01/2026 e está sem registro');
  await das.getByRole('button', { name: 'Registrar pagamento' }).click();
  await das.getByLabel('Dia do pagamento').fill('2026-01-19');
  await expectAccessible(page);
  await das.getByRole('button', { name: 'Salvar' }).click();
  await expect(das).toContainText('Pago em 19/01/2026');
  await das.getByRole('button', { name: 'Desfazer registro' }).click();
  await das.getByRole('button', { name: 'Confirmar' }).click();
  await expect(das).toContainText('está sem registro');
  await page.goto('/financeiro/titulos');
  await page.getByRole('button', { name: 'Cancelar Venda grande' }).click();
  await page.getByLabel('Motivo do cancelamento').fill('Teste');
  await page.getByRole('button', { name: 'Confirmar cancelamento' }).click();
  await expect(page.getByRole('heading', { name: 'Venda grande' })).toBeHidden();
  await page.goto('/financeiro/titulos');
  await expectAccessible(page);
  await page.getByRole('button', { name: /^Estornar R\$ 40,00/ }).click();
  await page.getByLabel('Motivo do estorno').fill('Conta errada');
  await page.getByRole('button', { name: 'Confirmar estorno' }).click();
  await expect(missing).toContainText('R$ 100,10');
  await page.getByRole('button', { name: 'Cancelar Encomenda' }).click();
  await page.getByLabel('Motivo do cancelamento').fill('Desistência');
  await page.getByRole('button', { name: 'Confirmar cancelamento' }).click();
  await expect(page.getByText('Nada em aberto.')).toBeVisible();
  await page.goto('/financeiro/titulos?mes=2025-02');
  await expect(page.getByText('Cancelado. Motivo: Desistência')).toBeVisible();
  await expectAccessible(page);

  await nav.getByRole('link', { name: 'Conta' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/conta');
  await expect(page.getByRole('main').getByText(email)).toBeVisible();
  await expect(page.getByText('Acesso inicial, sem contrato e sem prazo.')).toBeVisible();
  await expectAccessible(page);

  // O contrato muda na hora o que aparece, sem apagar o que foi lançado.
  const output = setContract(email, '--recursos', 'financeiro', '--ate', '2090-12-31');
  expect(output).toContain('Recursos: COMPANY, FINANCIAL');
  await page.reload();
  await expect(page.getByText('Vale até 31/12/2090, inclusive.')).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Financeiro' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Fiscal' })).toBeHidden();
  await expectAccessible(page);
  await page.goto('/fiscal');
  await expect(page.getByText('Seu contrato não inclui esta área.')).toBeVisible();
  await expectAccessible(page);
  await page.goto('/painel');
  await expect(page.getByText('Saldo das contas')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Obrigações do MEI' })).toBeHidden();
  setContract(email, '--recursos', 'nenhum', '--ate', '2090-12-31');
  await page.goto('/painel');
  await expect(page.getByText('não fazem parte do seu contrato')).toBeVisible();
  await expectAccessible(page);

  expireContract(email);
  await page.goto('/financeiro');
  await expect(page).toHaveURL('/sem-contrato');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('sem contrato ativo');
  await expectAccessible(page);
  setContract(email, '--recursos', 'financeiro,fiscal');
  await page.goto('/sem-contrato');
  await expect(page).toHaveURL('/painel');
  await page.goto('/conta');
  await expect(page.getByText('Sem prazo para acabar.')).toBeVisible();

  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page).toHaveURL('/entrar');
  for (const path of [
    '/painel',
    '/empresa',
    '/financeiro',
    '/financeiro/cadastros',
    '/financeiro/titulos',
    '/financeiro/fluxo',
    '/financeiro/resultado',
    '/fiscal',
    '/fiscal/obrigacoes',
    '/conta',
    '/sem-contrato',
    '/cadastrar-empresa',
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL('/entrar');
  }
  await expectAccessible(page);

  await page.getByRole('link', { name: 'Esqueci minha senha' }).click();
  await page.getByLabel('E-mail da conta').fill(email);
  await page.getByRole('button', { name: 'Enviar link' }).click();
  await expect(page.getByRole('status')).toContainText('Se houver uma conta');

  await page.goto(await mailLink(request, email, '/redefinir-senha'));
  await expectAccessible(page);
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
