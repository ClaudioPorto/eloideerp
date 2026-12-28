import { execFileSync } from 'node:child_process';
import { randomInt, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { todayInBrazil } from '../src/lib/dates';
import { expectAccessible } from './accessible';
import { mailLink } from './mail';

// Cada teste usa um IP próprio para não disputar o limite de tentativas com os outros.
test.beforeEach(async ({ context }) => {
  const ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  await context.setExtraHTTPHeaders({ 'X-Forwarded-For': ip });
});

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
  // O menu lateral só aparece no computador.
  const isPhone = page.viewportSize()!.width < 1024;
  // Uma linha de qualquer lista.
  const row = (text: string | RegExp) =>
    page.getByRole('main').getByRole('row').filter({ hasText: text });
  const email = `e2e-${randomUUID()}@example.com`;

  await page.goto('/');
  await page.getByRole('main').getByRole('link', { name: 'Criar minha conta' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Criar conta');
  await expectAccessible(page);
  await page.getByLabel('Nome', { exact: true }).fill('Pessoa de Teste');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('primeira-senha-1');
  await page.getByRole('button', { name: 'Mostrar o que foi digitado' }).click();
  await expect(page.getByLabel('Senha', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByLabel('Senha', { exact: true }).press('Enter');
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
  await expect(page.getByRole('link', { name: 'Cadastrar caixa ou banco' })).toBeFocused();
  await page.getByRole('link', { name: isPhone ? 'Conta' : 'Configurações', exact: true }).focus();
  await page.keyboard.press('Enter');
  if (isPhone) await page.getByRole('link', { name: 'Empresa', exact: true }).click();
  await expect(page).toHaveURL('/empresa');
  const content = page.getByRole('main');
  await expect(content.getByText('Loja Fictícia')).toBeVisible();
  await expect(content.getByText('12.ABC.345/01DE-35')).toBeVisible();
  await expect(content.getByText('Desde 15/03/2024')).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Principal' });
  const trail = page.getByRole('navigation', { name: 'Você está em' });
  await expect(page.getByRole('link', { name: 'Empresa', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expectAccessible(page);

  await nav.getByRole('link', { name: 'Financeiro' }).click();
  await expect(page).toHaveURL('/financeiro');
  if (!isPhone) {
    // Recolhido, o menu mostra só os ícones, e as telas da área vão para o alto. A escolha fica.
    await page.getByRole('button', { name: 'Recolher o menu lateral' }).click();
    const areaNav = page.getByRole('navigation', { name: 'Telas de Financeiro' });
    await expect(areaNav.getByRole('link', { name: 'Fluxo de caixa' })).toBeVisible();
    await page.reload();
    await expect(nav.getByRole('link', { name: 'Fluxo de caixa' })).toBeHidden();
    await expect(nav.getByRole('link', { name: 'Financeiro' })).toBeVisible();
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Abrir o menu lateral' }).click();
    await expect(nav.getByRole('link', { name: 'Fluxo de caixa' })).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('searchbox', { name: 'Buscar em todo o sistema' })).toBeFocused();
    await page.getByRole('button', { name: 'Pessoa de Teste' }).click();
    await expect(
      page.getByRole('dialog', { name: 'Sua conta' }).getByRole('button', { name: 'Sair' }),
    ).toBeVisible();
    await expectAccessible(page);
    await page.keyboard.press('Escape');
  }
  await expect(page.getByText('Nenhuma entrada ou saída neste mês.')).toBeVisible();
  await expectAccessible(page);
  await nav.getByRole('link', { name: 'Cadastros' }).click();
  await expect(page).toHaveURL('/financeiro/clientes');
  await expect(page.getByText('Nenhum cliente cadastrado ainda')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Fornecedores' }).click();
  await expect(page.getByText('Nenhum fornecedor cadastrado ainda')).toBeVisible();
  await nav.getByRole('link', { name: 'Financeiro' }).click();
  await page.getByRole('link', { name: 'Caixa, bancos e cartões' }).click();
  await expect(page).toHaveURL('/financeiro/cadastros');
  await expect(page.getByText('Nenhum caixa ou banco ainda')).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar caixa ou banco' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Banco Fictício');
  await page.getByLabel('Tipo').selectOption('Banco (conta-corrente)');
  await page.getByLabel('Saldo inicial (R$)').fill('10.50');
  await page.getByLabel('Data do saldo inicial').fill('2025-01-31');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Informe o saldo' })).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('Saldo inicial (R$)').fill('1.234,56');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(row('Banco Fictício')).toContainText('R$ 1.234,56');
  await expect(row('Banco Fictício')).toContainText('31/01/2025');
  await page.getByRole('button', { name: 'Renomear Banco Fictício' }).click();
  await page.getByLabel('Novo nome').fill('Banco Novo');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Arquivar Banco Novo' }).click();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirmar arquivamento' }).click();
  await expect(row('Banco Novo')).toContainText('Inativo');
  await expect(page.getByRole('button', { name: 'Reativar Banco Novo' })).toBeVisible();
  await page.getByRole('button', { name: 'Reativar Banco Novo' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('button', { name: 'Arquivar Banco Novo' })).toBeVisible();
  await page.goto('/financeiro/categorias');
  await page.getByRole('button', { name: 'Adicionar categoria' }).click();
  await page.getByRole('textbox', { name: 'Nome' }).fill('Vendas');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(row('Vendas')).toContainText('Receita');
  await expectAccessible(page);
  await nav.getByRole('link', { name: 'Financeiro' }).click();
  const pick = (name: string) =>
    page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name }) })
      .click();
  await page.getByRole('button', { name: 'Registrar entrada ou saída' }).click();
  // Dá para cadastrar sem sair do formulário nem perder o que já foi digitado.
  const dialog = page.getByRole('dialog').last();
  await page.getByLabel('Descrição', { exact: true }).fill('Primeira venda');
  await page.getByRole('button', { name: 'Nova categoria de despesa' }).click();
  await expectAccessible(page);
  await dialog.getByLabel('Nome').fill('Material');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.getByLabel('Categoria')).toHaveValue(/.+/);
  await expect(page.getByLabel('Categoria').getByRole('option')).toHaveText(['Material']);
  await expect(page.getByLabel('Descrição', { exact: true })).toHaveValue('Primeira venda');
  await pick('Entrada');
  await page.getByLabel('Descrição', { exact: true }).fill('Primeira venda');
  await page.getByLabel('Valor (R$)').fill('99,90');
  await pick('Caixa');
  await expect(page.getByRole('button', { name: 'Novo caixa' })).toBeVisible();
  await pick('Banco');
  await page.getByLabel('A venda foi em outro dia').check();
  await page.getByLabel('Data da venda').fill('2025-02-01');
  await page.getByRole('button', { name: 'Novo cliente' }).click();
  await dialog.getByLabel('Nome').fill('Cliente da Hora');
  await dialog.getByLabel('CPF ou CNPJ, se tiver').fill('111');
  await dialog.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(dialog.getByRole('alert')).toContainText('CPF ou CNPJ inválido');
  await dialog.getByLabel('CPF ou CNPJ, se tiver').fill('');
  await dialog.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Novo cliente' })).toBeFocused();
  await expectAccessible(page);
  // A resposta se perde na primeira tentativa; a segunda não pode duplicar o registro.
  await page.route('**/financial-entries', async (route) => {
    await route.fetch();
    await route.abort();
  });
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Sem conexão' })).toBeVisible();
  await page.unroute('**/financial-entries');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(row('Primeira venda')).toHaveCount(1);
  await expect(page.getByText('Venda em 01/02/2025')).toBeVisible();
  const received = page.getByText('Recebido', { exact: true }).locator('..');
  await expect(received).toContainText('R$ 99,90');
  await expect(row('Primeira venda')).toContainText('Cliente da Hora');
  await page.getByRole('button', { name: 'Editar Primeira venda' }).click();
  await page.getByLabel('Cliente, se quiser').selectOption('Não informar');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(row('Primeira venda')).not.toContainText('Cliente da Hora');
  await page.getByRole('button', { name: 'Estornar Primeira venda' }).click();
  await page.getByLabel('Motivo do estorno').fill('Teste');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirmar estorno' }).click();
  await expect(page.getByText('Motivo: Teste')).toBeVisible();
  await expect(received).toContainText('R$ 0,00');
  await expectAccessible(page);

  // O fluxo do mês da conta: o registro estornado não muda o saldo.
  await page.getByRole('link', { name: 'Fluxo de caixa' }).click();
  await expect(page).toHaveURL('/financeiro/fluxo');
  const closing = page.getByText('Saldo final', { exact: true }).locator('..');
  await expect(closing).toContainText('R$ 1.234,56');
  await expectAccessible(page);
  await page.goto('/financeiro/fluxo?mes=2024-12');
  await expect(page.getByText('Nenhuma conta tinha saldo inicial até este mês.')).toBeVisible();
  await trail.getByRole('link', { name: 'Financeiro' }).click();

  await page.getByRole('link', { name: 'A pagar e a receber' }).click();
  await expect(page).toHaveURL('/financeiro/titulos');
  await expect(page.getByText('Nada em aberto.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Registrar entrada ou saída' }).click();
  await pick('Entrada');
  await page.getByLabel('Descrição', { exact: true }).fill('Encomenda');
  await page.getByLabel('Valor (R$)').fill('100,10');
  await page.getByLabel('Vencimento', { exact: true }).fill('2025-02-10');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(row('Encomenda')).toContainText('10/02/2025');
  await expect(row('Encomenda')).toContainText('Vencido');
  const missing = page.getByText('Falta receber', { exact: true }).locator('..');
  await expect(missing).toContainText('R$ 100,10');
  await page.getByRole('button', { name: 'Receber Encomenda' }).click();
  await expect(page.getByLabel('Valor recebido (R$)')).toHaveValue('100,10');
  await page.getByLabel('Valor recebido (R$)').fill('40');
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
  await expect(row('Encomenda').getByText('Falta R$ 60,10')).toBeVisible();
  await expect(missing).toContainText('R$ 60,10');
  // O resultado conta a venda inteira, mesmo recebida só em parte.
  await page.goto('/financeiro/resultado');
  await expect(
    page.getByRole('main').getByText('Vendas', { exact: true }).locator('..'),
  ).toContainText('R$ 100,10');
  await expectAccessible(page);
  await page.goto('/financeiro/resultado?mes=2024-01');
  await expect(page.getByText('Nenhuma receita ou despesa neste mês.')).toBeVisible();
  // Passar dinheiro de uma conta para outra muda os saldos delas, e não o total.
  await page.goto('/financeiro/transferencias');
  await expect(page.getByText('tenha pelo menos duas contas ativas')).toBeVisible();
  await expectAccessible(page);
  await page.goto('/financeiro');
  await page.getByRole('button', { name: 'Registrar entrada ou saída' }).click();
  await pick('Caixa');
  await page.getByRole('button', { name: 'Novo caixa' }).click();
  await dialog.getByLabel('Nome').fill('Caixa da loja');
  await dialog.getByLabel('Saldo inicial (R$)').fill('0');
  await dialog.getByLabel('Data do saldo inicial').fill('2025-01-31');
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(page.getByLabel('Qual caixa?').getByRole('option')).toHaveText(['Caixa da loja']);
  await page.goto('/financeiro/transferencias');
  await page.getByRole('button', { name: 'Transferir entre contas' }).click();
  await page.getByLabel('Para', { exact: true }).selectOption('Banco Novo');
  await page.getByLabel('Valor (R$)').fill('200,56');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'contas diferentes' })).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('Para', { exact: true }).selectOption('Caixa da loja');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(row('De Banco Novo para Caixa da loja')).toContainText('R$ 200,56');
  await expectAccessible(page);
  await page.goto('/financeiro/fluxo');
  await expect(page.getByText('Recebeu R$ 200,56 de outras contas.')).toBeVisible();
  await expect(page.getByText('Enviou R$ 200,56 a outras contas.')).toBeVisible();
  await expect(closing).toContainText(['R$ 1.274,56', 'R$ 1.074,00', 'R$ 200,56']);
  await expectAccessible(page);
  await page.goto('/financeiro/transferencias');
  await page.getByRole('button', { name: /^Estornar R\$ 200,56/ }).click();
  await page.getByLabel('Motivo do estorno').fill('Valor errado');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirmar estorno' }).click();
  await expect(page.getByText('Motivo: Valor errado')).toBeVisible();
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
  await page.getByRole('button', { name: 'Registrar entrada ou saída' }).click();
  await pick('Entrada');
  await page.getByLabel('Descrição', { exact: true }).fill('Venda grande');
  await page.getByLabel('Valor (R$)').fill('81.000,01');
  await page.getByLabel('Data da venda').fill('2025-03-10');
  await page.getByLabel('Vencimento', { exact: true }).fill('2025-03-10');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(row('Venda grande')).toBeVisible();
  await page.goto('/fiscal?ano=2025');
  await page.getByRole('button', { name: 'Classificar Vendas' }).click();
  await page.getByLabel('Como esta receita conta').selectOption('Comércio');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Você passou do limite do MEI em R$ 0,01')).toBeVisible();
  await expectAccessible(page);
  // A declaração de 2025 vence em 2026 e usa os valores classificados.
  await page.getByRole('link', { name: 'Obrigações do MEI' }).click();
  await expect(page).toHaveURL('/fiscal/obrigacoes');
  await page.goto('/fiscal/obrigacoes?ano=2026');
  await expect(figure('Comércio e indústria')).toContainText('R$ 81.000,01');
  await expectAccessible(page);
  const das = page.getByRole('listitem').filter({ hasText: 'DAS de dezembro de 2025' });
  await expect(das).toContainText('Venceu em 20/01/2026 e está sem registro');
  await das.getByRole('button', { name: 'Registrar pagamento' }).click();
  await page.getByLabel('Dia do pagamento').fill('2026-01-19');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(das).toContainText('Pago em 19/01/2026');
  await das.getByRole('button', { name: 'Desfazer registro' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(das).toContainText('está sem registro');
  await page.goto('/financeiro/titulos');
  await page.getByRole('button', { name: 'Cancelar Venda grande' }).click();
  await page.getByLabel('Motivo do cancelamento').fill('Teste');
  await page.getByRole('button', { name: 'Confirmar cancelamento' }).click();
  await expect(row('Venda grande')).toBeHidden();
  await page.goto('/financeiro/titulos');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Ver os pagamentos de Encomenda' }).click();
  await expectAccessible(page);
  await page.getByRole('button', { name: /^Estornar R\$ 40,00/ }).click();
  await page.getByLabel('Motivo do estorno').fill('Conta errada');
  await page.getByRole('button', { name: 'Confirmar estorno' }).click();
  await expect(missing).toContainText('R$ 100,10');
  await page.getByRole('button', { name: 'Fechar' }).click();
  await page.getByRole('button', { name: 'Cancelar Encomenda' }).click();
  await page.getByLabel('Motivo do cancelamento').fill('Desistência');
  await page.getByRole('button', { name: 'Confirmar cancelamento' }).click();
  await expect(page.getByText('Nada em aberto.')).toBeVisible();
  await page.goto('/financeiro/titulos?mes=2025-02');
  await expect(page.getByText('Motivo: Desistência')).toBeVisible();
  await expectAccessible(page);
  // O cadastro de clientes e fornecedores entra na venda e mostra o que cada um deve.
  await page.goto('/financeiro/clientes');
  await expect(page.getByRole('button', { name: 'Editar Cliente da Hora' })).toBeVisible();
  await page.getByRole('button', { name: 'Novo cliente' }).click();
  await page.getByRole('textbox', { name: 'Nome' }).fill('Maria Fictícia');
  await page.getByLabel('CPF ou CNPJ').fill('529.982.247-24');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'inválido' })).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('CPF ou CNPJ').fill('529.982.247-25');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(row('Maria Fictícia')).toContainText('529.982.247-25');
  await page.getByRole('button', { name: 'Editar Maria Fictícia' }).click();
  await page.getByLabel('Telefone com DDD').fill('11987654321');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('(11) 98765-4321')).toBeVisible();
  // A busca não depende de acento, e o filtro e a ordem valem para o que ela achou.
  const status = page.getByRole('main').getByRole('status');
  await expect(status).toHaveText('Mostrando 1 a 2 de 2 registros');
  const search = page.getByRole('main').getByRole('searchbox');
  await search.fill('ficticia 529.982');
  await expect(row('Cliente da Hora')).toBeHidden();
  await expect(status).toHaveText('Mostrando 1 a 1 de 1 registro');
  await page.getByLabel('Categoria').selectOption('Empresa');
  await expect(page.getByText('Nada encontrado.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Limpar a busca e os filtros' }).click();
  await expect(search).toHaveValue('');
  if (isPhone) await page.getByLabel('Ordenar por').selectOption('Nome, decrescente');
  else {
    await page.getByRole('button', { name: 'Nome' }).click();
    await page.getByRole('button', { name: 'Nome' }).click();
  }
  await expect(page.getByRole('rowheader')).toHaveText(['Maria Fictícia', 'Cliente da Hora']);
  // Quem também vende para a empresa aparece nas duas listas.
  await page.getByRole('button', { name: 'Editar Cliente da Hora' }).click();
  await page.getByRole('checkbox', { name: 'Fornecedor' }).check();
  await page.getByRole('checkbox', { name: 'Cliente' }).uncheck();
  await page.getByRole('checkbox', { name: 'Fornecedor' }).uncheck();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Marque se é cliente' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Cliente' }).check();
  await page.getByRole('checkbox', { name: 'Fornecedor' }).check();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.getByRole('link', { name: 'Fornecedores' }).click();
  await expect(page.getByRole('rowheader')).toHaveText(['Cliente da Hora']);
  // Uma venda parcelada vira um vencimento por mês, e o cancelamento pode valer para todos.
  await page.goto('/financeiro/titulos');
  await page.getByRole('button', { name: 'Registrar entrada ou saída' }).click();
  await pick('Entrada');
  await page.getByLabel('Descrição', { exact: true }).fill('Bolo');
  await page.getByLabel('Valor (R$)').fill('100');
  await page.getByLabel('Cliente, se quiser').selectOption('Maria Fictícia');
  await page.getByLabel('Número de parcelas').fill('3');
  await page.getByLabel('Vencimento', { exact: true }).fill('2025-01-31');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('rowheader')).toHaveText(['Bolo (1/3)', 'Bolo (2/3)', 'Bolo (3/3)']);
  await expect(row('Bolo (2/3)')).toContainText('28/02/2025');
  await expect(missing).toContainText('R$ 100,00');
  await expect(row('Maria Fictícia')).toHaveCount(3);
  await page.goto('/financeiro/clientes');
  await expect(row('Maria Fictícia')).toContainText('R$ 100,00');
  await page.getByRole('link', { name: 'R$ 100,00, ver em aberto de Maria Fictícia' }).click();
  await expect(page.getByRole('heading', { name: 'Em aberto com Maria Fictícia' })).toBeVisible();
  await expect(row('Bolo')).toHaveCount(3);
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Ver de todos' }).click();
  await expect(page).toHaveURL('/financeiro/titulos');
  // Os juros entram na conta e o desconto não; os dois encerram a parcela pelo valor certo.
  await page.getByRole('button', { name: 'Receber Bolo (1/3)' }).click();
  await page.getByLabel('Valor recebido (R$)').fill('34,34');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'juros ou multa' })).toBeVisible();
  await page.getByLabel('Juros e multa (R$)').fill('2');
  await page.getByLabel('Desconto (R$)').fill('1');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(row('Bolo (1/3)')).toBeHidden();
  await expect(missing).toContainText('R$ 66,66');
  await page.goto('/financeiro/resultado');
  await expect(page.getByText('Juros e multas recebidos').locator('..')).toContainText('R$ 2,00');
  await expect(page.getByText('Descontos concedidos').locator('..')).toContainText('R$ 1,00');
  await expectAccessible(page);
  await page.goto('/financeiro/titulos?mes=2025-01');
  await page.getByRole('button', { name: 'Ver os pagamentos de Bolo (1/3)' }).click();
  await expect(page.getByText('Inclui R$ 2,00 de juros e multa')).toBeVisible();
  await expect(page.getByText('Desconto de R$ 1,00')).toBeVisible();
  await page.getByRole('button', { name: /^Estornar R\$ 34,34/ }).click();
  await page.getByLabel('Motivo do estorno').fill('Valor errado');
  await page.getByRole('button', { name: 'Confirmar estorno' }).click();
  await expect(page.getByText('Estornado. Motivo: Valor errado')).toBeVisible();
  await page.goto('/financeiro/titulos');
  await page
    .getByRole('button', { name: 'Cancelar todas as parcelas junto com Bolo (2/3)' })
    .click();
  await page.getByLabel('Motivo do cancelamento').fill('Desistência');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirmar cancelamento' }).click();
  await expect(page.getByText('Nada em aberto.')).toBeVisible();
  // O mesmo formulário registra o que já foi recebido e o que ainda falta receber.
  await page.goto('/financeiro');
  await page.getByRole('button', { name: 'Registrar entrada ou saída' }).click();
  await pick('Entrada');
  await page.getByLabel('Descrição', { exact: true }).fill('Venda no balcão');
  await page.getByLabel('Cliente, se quiser').selectOption('Maria Fictícia');
  await page.getByLabel('Valor (R$)').fill('10');
  await pick('Caixa');
  await page.getByRole('button', { name: 'Salvar' }).click();
  const sale = row('Venda no balcão');
  await expect(sale).toContainText('Maria Fictícia');
  await sale.getByRole('button', { name: 'Editar Venda no balcão' }).click();
  await dialog.getByLabel('Caixa ou banco').selectOption('Banco Novo');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(sale).toContainText('Banco Novo');
  await page.getByRole('button', { name: 'Registrar entrada ou saída' }).click();
  await pick('Entrada');
  await page.getByLabel('Descrição', { exact: true }).fill('Torta');
  await page.getByLabel('Valor (R$)').fill('90');
  await pick('Ainda não recebi');
  await expect(page.getByLabel('Valor (R$)')).toHaveValue('90');
  await page.getByLabel('Número de parcelas').fill('2');
  await page.getByLabel('Vencimento', { exact: true }).fill('2025-03-10');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page).toHaveURL('/financeiro/titulos');
  await expect(page.getByRole('rowheader')).toHaveText(['Torta (1/2)', 'Torta (2/2)']);
  await page.getByRole('button', { name: 'Editar Torta (1/2)' }).click();
  await expect(page.getByText('Vale para todas as parcelas.')).toBeVisible();
  await page.getByLabel('Cliente, se quiser').selectOption('Maria Fictícia');
  await page.getByRole('button', { name: 'Salvar' }).click();
  const cakes = row('Torta');
  await expect(cakes).toContainText(['Maria Fictícia', 'Maria Fictícia']);

  // A compra no cartão só mexe no saldo quando a fatura é paga, e as compras saem juntas.
  await page.goto('/financeiro/cartoes');
  await expect(page.getByText('Cadastre o cartão da empresa')).toBeVisible();
  await expectAccessible(page);
  await page.goto('/financeiro/categorias');
  await page.getByRole('button', { name: 'Adicionar categoria' }).click();
  await page.getByRole('textbox', { name: 'Nome' }).fill('Combustível');
  await dialog.getByLabel('Tipo').selectOption('Despesa');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(row('Combustível')).toContainText('Despesa');
  // Uma subcategoria nasce dentro da categoria pai, e pode mudar de lugar.
  await page.getByRole('button', { name: 'Criar subcategoria em Combustível' }).click();
  await expectAccessible(page);
  await dialog.getByLabel('Nome').fill('Etanol');
  await page.getByRole('button', { name: 'Salvar' }).click();
  const ethanol = page
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: 'Etanol' }) });
  await expect(ethanol).toContainText('Combustível');
  await page.getByRole('button', { name: 'Editar Etanol' }).click();
  await expect(dialog.getByLabel('Categoria pai').getByRole('option')).toHaveText([
    'Nenhuma: é uma categoria principal',
    'Combustível',
    'Material',
  ]);
  await dialog.getByLabel('Categoria pai').selectOption('Material');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(ethanol).toContainText('Material');
  await page.getByRole('button', { name: 'Editar Etanol' }).click();
  await dialog.getByLabel('Categoria pai').selectOption('Combustível');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(ethanol).toContainText('Combustível');
  await page.getByRole('button', { name: 'Arquivar Combustível' }).click();
  await page.getByRole('button', { name: 'Confirmar arquivamento' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'tem subcategorias ativas' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Fechar' }).click();
  await expectAccessible(page);
  await page.goto('/financeiro/cadastros');
  await page.getByRole('button', { name: 'Adicionar cartão' }).click();
  await page.getByLabel('Nome do cartão').fill('Cartão Azul');
  await page.getByLabel('Dia do fechamento').fill('28');
  await page.getByLabel('Dia do vencimento').fill('5');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(row('Cartão Azul')).toContainText(/28.*5/);
  await page.goto('/financeiro');
  await page.getByRole('button', { name: 'Registrar entrada ou saída' }).click();
  await page.getByLabel('Descrição', { exact: true }).fill('Gasolina');
  await page.getByLabel('Valor (R$)').fill('100');
  await pick('Cartão de crédito');
  await page.getByLabel('Data da compra').fill('2025-12-25');
  await expect(page.getByLabel('Entra na fatura que vence em')).toHaveValue('2026-01-05');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page).toHaveURL('/financeiro/cartoes');
  await expect(page.getByRole('heading', { name: 'Fatura de 05/01/2026' })).toBeVisible();
  await page.getByRole('button', { name: 'Registrar entrada ou saída' }).click();
  await page.getByLabel('Descrição', { exact: true }).fill('Pneu');
  await page.getByLabel('Categoria').selectOption('Combustível › Etanol');
  await page.getByLabel('Valor (R$)').fill('300,50');
  await page.getByLabel('Data da compra').fill('2025-12-26');
  await page.getByLabel('Em quantas vezes?').fill('2');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('heading', { name: 'Fatura de 05/02/2026' })).toBeVisible();
  await expectAccessible(page);
  await page.goto('/financeiro/titulos');
  await expect(row('Fatura Cartão Azul')).toHaveCount(2);
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Ver e pagar Fatura Cartão Azul de 05/01/2026' }).click();
  await page.getByRole('button', { name: 'Pagar fatura Cartão Azul de 05/01/2026' }).click();
  await page.getByLabel('De onde sai o dinheiro?').selectOption('Banco Novo');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirmar pagamento de R$ 250,25' }).click();
  await expect(page.getByRole('heading', { name: 'Fatura de 05/01/2026' })).toBeHidden();
  await page.goto('/financeiro');
  const payment = row('Fatura Cartão Azul');
  await expect(payment).toContainText('250,25');
  await payment.getByRole('button', { name: 'Ver as compras da Fatura Cartão Azul' }).click();
  await expect(dialog.getByText('Gasolina, em 25/12/2025')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Fechar' }).click();
  await payment.getByRole('button', { name: 'Editar Fatura Cartão Azul' }).click();
  await page.getByLabel('De onde saiu o dinheiro?').selectOption('Caixa da loja');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(payment).toContainText('Caixa da loja');
  await payment.getByRole('button', { name: 'Estornar Fatura Cartão Azul' }).click();
  await page.getByLabel('Motivo do estorno').fill('Outra conta');
  await page.getByRole('button', { name: 'Confirmar estorno' }).click();
  await expect(payment).toContainText('Motivo: Outra conta');
  await page.goto('/financeiro/cartoes');
  await expect(page.getByRole('heading', { name: 'Fatura de 05/01/2026' })).toBeVisible();

  // O resultado mostra o total da categoria pai e, ao abrir, o que está dentro dela.
  await page.goto('/financeiro/resultado?mes=2025-12');
  const fuel = page.getByRole('listitem').filter({ hasText: 'Combustível' });
  await expect(fuel).toContainText('R$ 400,50');
  await expect(page.getByText('Etanol')).toBeHidden();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Combustível' }).click();
  await expect(fuel.getByRole('listitem')).toContainText([
    /Etanol.*R\$\s300,50/,
    /Direto.*R\$\s100,00/,
  ]);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Mostrar só os totais' }).click();
  await expect(page.getByText('Etanol')).toBeHidden();

  // A conta fixa aparece sozinha; o valor muda num mês só ou dali em diante, e dá para parar.
  await page.goto('/financeiro/fixas');
  await expect(page.getByText('Nenhuma conta fixa ainda')).toBeVisible();
  await expectAccessible(page);
  await page.goto('/financeiro');
  await page.getByRole('button', { name: 'Registrar entrada ou saída' }).click();
  await page.getByLabel('Descrição', { exact: true }).fill('Aluguel');
  await page.getByLabel('Valor (R$)').fill('800');
  await pick('Ainda não paguei');
  await page.getByLabel('Repete todo mês').check();
  await expect(page.getByLabel('Número de parcelas')).toBeHidden();
  await page.getByLabel('Primeiro vencimento').fill(todayInBrazil());
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page).toHaveURL('/financeiro/fixas');
  await expect(page.getByText(/^Vence todo dia/)).toBeVisible();
  await page.getByRole('button', { name: 'Mudar valor de Aluguel' }).click();
  await page.getByLabel('Novo valor (R$)').fill('850');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar valor' }).click();
  await expect(page.getByText('R$ 850,00')).toBeVisible();
  await page.goto('/financeiro/titulos');
  const rent = row('Aluguel').first();
  await expect(rent).toContainText('Todo mês');
  await expect(rent).toContainText('800,00');
  await rent.getByRole('button', { name: 'Mudar valor de Aluguel' }).click();
  await page.getByLabel('Valor certo (R$)').fill('790');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar valor' }).click();
  await expect(rent).toContainText('790,00');
  await page.goto('/financeiro/fixas');
  await page.getByRole('button', { name: 'Parar de repetir Aluguel' }).click();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Nenhuma conta fixa ainda')).toBeVisible();
  await page.goto('/financeiro/titulos');
  await expect(rent).toContainText('790,00');

  // Produtos e serviços: cadastra, muda o preço e arquiva.
  await page.goto('/vendas/produtos');
  await expect(page.getByText('Nada cadastrado ainda.')).toBeVisible();
  await page.getByRole('button', { name: 'Novo produto ou serviço' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Bolo de chocolate');
  await page.getByLabel('Vendido por').selectOption('Quilo (kg)');
  await page.getByLabel('Preço em reais').fill('10.5');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Informe o preço' })).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('Preço em reais').fill('40');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const cake = row('Bolo');
  await expect(cake).toContainText('R$ 40,00');
  await cake.getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Preço em reais').fill('45,90');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(cake).toContainText('R$ 45,90');
  await cake.getByRole('button', { name: 'Arquivar' }).click();
  await page.getByRole('button', { name: 'Confirmar arquivamento' }).click();
  await expect(cake).toContainText('Inativo');
  await cake.getByRole('button', { name: 'Reativar' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(cake).toContainText('Ativo');

  // Estoque e ficha técnica: o bolo leva farinha e recheio, e o recheio tem a receita dele.
  await cake.getByRole('link', { name: 'Estoque, ficha técnica e fornecedores' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bolo de chocolate');
  await page.getByRole('button', { name: 'Montar a ficha técnica' }).click();
  await page.getByLabel('Quanto esta ficha faz?').fill('2');
  const addIngredient = async (index: number, name: string, quantity: string, measure: string) => {
    await page.getByRole('button', { name: 'Cadastrar um novo' }).click();
    const dialog = page.getByRole('dialog', { name: 'Novo insumo' });
    await dialog.getByLabel('Nome').fill(name);
    await dialog.getByLabel('Medido em').selectOption('Quilo (kg)');
    if (index === 0) await expectAccessible(page);
    await dialog.getByRole('button', { name: 'Cadastrar' }).click();
    await expect(dialog).toBeHidden();
    const row = page.getByRole('group', { name: `Insumo ${index + 1}` });
    await expect(row.getByRole('option', { name, exact: true })).toBeAttached();
    await row.getByLabel('Quantidade').fill(quantity);
    await row.getByLabel('Medida').selectOption(measure);
  };
  await addIngredient(0, 'Farinha', '1', 'kg');
  await page.getByRole('button', { name: 'Mais um insumo' }).click();
  await addIngredient(1, 'Recheio', '400', 'g');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar ficha técnica' }).click();
  const recipe = page.getByRole('region', { name: 'Ficha técnica' });
  await expect(recipe).toContainText('Para fazer 2 kg, você usa:');
  await expect(recipe).toContainText('400 g');
  await recipe.getByRole('link', { name: 'Recheio' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recheio');
  await page.getByRole('button', { name: 'Montar a ficha técnica' }).click();
  await page.getByLabel('Insumo', { exact: true }).selectOption('Bolo de chocolate');
  await page.getByLabel('Quantidade').fill('1');
  await page.getByRole('button', { name: 'Salvar ficha técnica' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'já leva este item na ficha técnica dele' }),
  ).toBeVisible();
  await page.getByLabel('Insumo', { exact: true }).selectOption('Farinha');
  await page.getByLabel('Quantidade').fill('100');
  await page.getByLabel('Medida').last().selectOption('g');
  await page.getByRole('button', { name: 'Salvar ficha técnica' }).click();
  await recipe.getByRole('link', { name: 'Farinha' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Farinha');
  await page.getByRole('button', { name: 'Atualizar estoque' }).click();
  await page.getByText('Chegou', { exact: true }).click();
  await page.getByLabel('Quanto chegou?').fill('1,1');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  const stock = page.getByRole('region', { name: 'Estoque' });
  await expect(stock).toContainText('1,1 kg');

  // Produzir avisa o que falta, sem impedir, e pode ser desfeito.
  await page.goto('/vendas/produtos');
  await cake.getByRole('link', { name: 'Estoque, ficha técnica e fornecedores' }).click();
  await page.getByRole('button', { name: 'Registrar produção' }).click();
  await expect(page.getByText('dá para fazer 2,115 kg')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registrar', exact: true })).toBeVisible();
  await page.getByLabel('Quanto você fez?').fill('4');
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('Farinha0,98 kg');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Registrar mesmo assim' }).click();
  await expect(stock).toContainText('4 kg');
  await expectAccessible(page);
  await page.goto('/painel');
  await expect(page.getByRole('heading', { name: 'Hora de repor 1 item' })).toBeVisible();
  await expectAccessible(page);
  await page.goto('/vendas/estoque');
  await expect(page.getByRole('region', { name: 'Avisos do estoque' })).toContainText(
    'FarinhaFalta: 0,98 kgComprar 0,98 kg',
  );
  await expectAccessible(page);
  await page.goto('/vendas/produtos');
  await cake.getByRole('link', { name: 'Estoque, ficha técnica e fornecedores' }).click();
  await page.getByRole('button', { name: 'Desfazer a produção de 4 kg' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Produção desfeita')).toBeVisible();
  await expect(stock).toContainText('0 kg');

  // O recheio é insumo do bolo e também passa a ser vendido.
  await page.goto('/vendas/produtos');
  const filling = row('Recheio');
  await expect(filling).toContainText(/Produto\s*Insumo.*Não vende/);
  await filling.getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Eu vendo este item').check();
  await page.getByLabel('Preço em reais').fill('30');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(filling).toContainText('R$ 30,00');
  await filling.getByRole('link', { name: 'ficha técnica' }).click();
  await expect(page.getByText('É insumo de:')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bolo de chocolate' })).toBeVisible();

  // Um serviço também tem ficha técnica, com produtos e outros serviços.
  await page.goto('/vendas/produtos');
  await page.getByRole('button', { name: 'Novo produto ou serviço' }).click();
  await page.getByRole('group', { name: 'O que é?' }).getByText('Serviço').click();
  await page.getByLabel('Nome', { exact: true }).fill('Festa infantil');
  await expectAccessible(page);
  // Salva e já segue para a ficha técnica; ao voltar, a lista tem o cadastro novo.
  await page.getByRole('button', { name: 'Salvar e completar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Festa infantil');
  await page.goBack();
  await expect(row('Festa infantil')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goForward();
  await page.getByRole('button', { name: 'Editar cadastro' }).click();
  await page.getByLabel('Preço em reais').fill('350');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Estoque' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Montar a ficha técnica' }).click();
  await expect(page.getByLabel('Para quantos serviços?')).toHaveValue('1');
  await page.getByLabel('Insumo', { exact: true }).selectOption('Bolo de chocolate');
  await page.getByLabel('Quantidade').fill('3');
  await page.getByRole('button', { name: 'Mais um insumo' }).click();
  await page.getByRole('button', { name: 'Cadastrar um novo' }).click();
  const helper = page.getByRole('dialog', { name: 'Novo insumo' });
  await helper.getByText('Serviço', { exact: true }).click();
  await helper.getByLabel('Nome').fill('Montagem');
  await helper.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(helper).toBeHidden();
  await page.getByLabel('Quantidade').last().fill('1');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar ficha técnica' }).click();
  await expect(recipe).toContainText('Para cada serviço, você usa:');
  await expect(recipe).toContainText('Montagem1 un');
  await expect(page.getByRole('button', { name: 'Registrar produção' })).toHaveCount(0);
  await expectAccessible(page);

  // A viagem é cobrada por quilômetro, e a ficha dela é para 100 km.
  await page.goto('/vendas/produtos');
  await page.getByRole('button', { name: 'Novo produto ou serviço' }).click();
  await page.getByRole('group', { name: 'O que é?' }).getByText('Serviço').click();
  await page.getByLabel('Nome', { exact: true }).fill('Viagem');
  await page.getByLabel('Cobrado por').selectOption('Quilômetro (km)');
  await page.getByLabel('Preço em reais por km, se tiver').fill('3,50');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const trip = row('Viagem');
  await expect(trip).toContainText('R$ 3,50 por km');
  await trip.getByRole('link', { name: 'Ficha técnica' }).click();
  await page.getByRole('button', { name: 'Montar a ficha técnica' }).click();
  await page.getByLabel('Esta ficha é para quanto?').fill('100');
  await page.getByLabel('Insumo', { exact: true }).selectOption('Montagem');
  await page.getByLabel('Quantidade').fill('0,5');
  await page.getByRole('button', { name: 'Salvar ficha técnica' }).click();
  await expect(recipe).toContainText('Para 100 km, você usa:');
  await expectAccessible(page);

  // Orçamento: monta, muda, recusa, reabre e vira venda no Financeiro.
  await nav.getByRole('link', { name: 'Vendas' }).click();
  await expect(page).toHaveURL('/vendas');
  await expect(page.getByText('Nenhum orçamento ainda.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Novo orçamento' }).click();
  await page.getByRole('button', { name: 'Novo cliente' }).click();
  const customer = page.getByRole('dialog', { name: 'Novo cliente' });
  await customer.getByLabel('Nome').fill('Cliente do Orçamento');
  await customer.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(customer).toBeHidden();
  await page.getByLabel('Escolher da sua lista').selectOption('Bolo de chocolate');
  await expect(page.getByLabel('Produto ou serviço')).toHaveValue('Bolo de chocolate');
  await expect(page.getByLabel('Preço (R$)')).toHaveValue('45,90');
  await expect(page.getByRole('option', { name: 'Farinha' })).toHaveCount(0);
  await page.getByLabel('Quantidade').fill('1,5');
  await page.getByRole('button', { name: 'Mais um item' }).click();
  await page.getByLabel('Produto ou serviço').nth(1).fill('Item a mais');
  await page.getByLabel('Preço (R$)').nth(1).fill('10');
  // O que já foi digitado vai para o cadastro.
  await page.getByRole('button', { name: 'Cadastrar na sua lista' }).click();
  const product = page.getByRole('dialog', { name: 'Novo produto ou serviço' });
  await expect(product.getByLabel('Nome')).toHaveValue('Item a mais');
  await product.getByText('Serviço', { exact: true }).click();
  await expectAccessible(page);
  await product.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(product).toBeHidden();
  await expect(
    page.getByLabel('Escolher da sua lista').nth(1).getByRole('option', { selected: true }),
  ).toHaveText('Item a mais');
  await page.getByLabel('Preço (R$)').nth(1).fill('10.50');
  await page.getByLabel('Desconto em reais, se quiser').fill('8,85');
  await expect(page.getByText('Total: R$ 60,00')).toBeVisible();
  await page.getByLabel('Observações, se quiser').fill('Entrega no sábado.\nPagamento por Pix.');
  await page.getByRole('button', { name: 'Salvar orçamento' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Item 2: informe o preço em reais' }),
  ).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Tirar item 2' }).click();
  await page.getByRole('button', { name: 'Salvar orçamento' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Orçamento 1');
  const paper = page.getByRole('article', { name: 'Orçamento para o cliente' });
  await expect(paper).toContainText('Cliente do Orçamento');
  await expect(paper).toContainText('1,5 × R$ 45,90');
  await expect(paper).toContainText('Total: R$ 60,00');
  await expectAccessible(page);
  // Na impressão sai só o orçamento.
  await page.emulateMedia({ media: 'print' });
  await expect(paper).toBeVisible();
  await expect(nav).toBeHidden();
  await expect(page.getByRole('button', { name: 'Cliente aprovou' })).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('main').getByRole('link', { name: 'Editar' }).click();
  await page.getByLabel('Quantidade').fill('2,5');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar orçamento' }).click();
  await expect(paper).toContainText('Total: R$ 105,90');
  // 2,5 kg de bolo levam 1,3 kg de farinha, e há 1,1.
  await expect(page.getByText('falta no estoque')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Farinha0,2 kg');
  await page.getByRole('button', { name: 'Cliente recusou' }).click();
  await page.getByRole('button', { name: 'Reabrir orçamento' }).click();
  await page.getByRole('button', { name: 'Cliente aprovou' }).click();
  await expectAccessible(page);
  await page.getByText('Ainda não', { exact: true }).click();
  await expect(page.getByLabel('Vencimento', { exact: true })).toBeVisible();
  await expectAccessible(page);
  await page.getByText('Sim, já recebi').click();
  await page.getByRole('button', { name: 'Registrar venda' }).click();
  await expect(page.getByText('Registrado como já recebido.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Copiar para um novo' }).click();
  await expect(page.getByText('Copiado do orçamento 1.')).toBeVisible();
  await expect(page.getByLabel('Produto ou serviço')).toHaveValue('Bolo de chocolate');
  await page.goto('/vendas');
  await expect(row('Orçamento 1')).toContainText('Cliente do Orçamento');
  await page.getByLabel('Situação').selectOption('Recusado');
  await expect(row('Orçamento 1')).toBeHidden();
  await page.getByLabel('Situação').selectOption('Aprovado');
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Orçamento 1', exact: true }).click();
  await page.getByRole('link', { name: 'Ver no Financeiro' }).click();
  await expect(row('Venda do orçamento 1')).toContainText('105,90');

  // Nota fiscal: a da venda já vem preenchida; a de serviço é emitida no portal e registrada aqui.
  await page.goto('/vendas/notas');
  await expect(page.getByText('Nenhuma nota fiscal ainda.')).toBeVisible();
  await expectAccessible(page);
  await page.goto('/vendas');
  await page.getByRole('link', { name: 'Orçamento 1', exact: true }).click();
  await page.getByRole('link', { name: 'Preparar nota fiscal' }).click();
  await expect(page.getByText('Com os dados do orçamento 1.')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'NFC-e' })).toBeChecked();
  await expect(page.getByText('Total da nota: R$ 105,90')).toBeVisible();
  await expectAccessible(page);
  // Em uma nota de serviço, o bolo fica de fora.
  await page.getByText('NFS-e', { exact: true }).click();
  await expect(page.getByText('Fica de fora desta nota: Bolo de chocolate.')).toBeVisible();
  await expect(page.getByLabel('Descrição', { exact: true })).toHaveValue('');
  await expectAccessible(page);
  await page.getByText('NFC-e', { exact: true }).click();
  await expect(page.getByLabel('Descrição', { exact: true })).toHaveValue('Bolo de chocolate');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('NFC-e em rascunho');
  await expect(page.getByText('Pronta para emitir')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Ver o orçamento desta venda' }).click();
  await expect(page.getByRole('link', { name: 'NFC-e em rascunho' })).toBeVisible();
  await expectAccessible(page);

  await page.goto('/vendas/notas/nova');
  await page.getByLabel('Descrição', { exact: true }).fill('Entrega especial');
  await page.getByLabel('Preço (R$)').fill('80');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByText('Falta o código do serviço.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('main').getByRole('link', { name: 'Editar' }).click();
  await page.getByLabel('Código do serviço, se já souber').fill('14.01.01');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByText('Pronta para emitir')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copiar Código do serviço' })).toBeVisible();
  await page.getByRole('button', { name: 'Já emiti: registrar chave' }).click();
  await page.getByLabel('Chave de acesso').fill('123');
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).not.toBeEmpty();
  await expectAccessible(page);
  const month = todayInBrazil().slice(2, 7).replace('-', '');
  await page
    .getByLabel('Chave de acesso')
    .fill(`43149021212ABC34501DE350000000000042${month}1234567890`);
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('NFS-e 42');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Registrar cancelamento da NFS-e 42' }).click();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await expect(page.getByText('Cancelada', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Desfazer cancelamento da NFS-e 42' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Emitida', { exact: true })).toBeVisible();
  await page.goto('/vendas/notas');
  await expect(row('NFS-e 42')).toContainText('R$ 80,00');
  await expectAccessible(page);
  await row('NFC-e em rascunho').getByRole('link', { name: 'NFC-e em rascunho' }).first().click();
  await page.getByRole('button', { name: 'Descartar rascunho' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page).toHaveURL('/vendas/notas');
  await expect(row('NFC-e em rascunho')).toBeHidden();

  // Veículo: óleo e pneus pela duração, combustível e o lucro de uma viagem, por km e no total.
  await page.goto('/vendas/veiculos');
  await expect(page.getByText('Nenhum veículo ainda.')).toBeVisible();
  await page.getByRole('button', { name: 'Novo veículo' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Gol branco');
  await page.getByLabel('Placa, se quiser').fill('abc-1234');
  await page.getByLabel('Km do painel hoje').fill('50.000,5');
  await page.getByLabel('Quantos km faz por litro').fill('10');
  await page.getByLabel('Preço do litro em reais').fill('6');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Informe o km' })).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('Km do painel hoje').fill('50.000');
  await page.getByRole('button', { name: 'Salvar' }).click();
  const car = row('Gol branco');
  await expect(car).toContainText('Principal');
  await expect(car).toContainText('ABC-1234');
  await expect(car).toContainText('R$ 0,60');
  await expectAccessible(page);
  await car.getByRole('link', { name: 'Custos, trocas e km' }).click();
  for (const { name, quantity, cost, lifespan, last } of [
    { name: 'Troca de óleo', quantity: '1', cost: '400', lifespan: '10.000', last: '40.500' },
    { name: 'Pneus', quantity: '4', cost: '400', lifespan: '50.000', last: '' },
  ]) {
    await page.getByRole('button', { name: 'Adicionar item' }).click();
    await page.getByLabel('O que é?').fill(name);
    await page.getByLabel('Quantos usa ao mesmo tempo?').fill(quantity);
    await page.getByLabel('Quanto custa cada um').fill(cost);
    await page.getByLabel('Dura quantos km?').fill(lifespan);
    await page.getByLabel('Com quantos km foi a última troca').fill(last);
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('heading', { level: 3, name })).toBeVisible();
  }
  const perKm = page.getByRole('region', { name: 'Custo de cada km' });
  await expect(perKm).toContainText('R$ 0,672');
  await expect(perKm).toContainText('Pneus');
  await expect(perKm).toContainText('sobram R$ 2,828 em cada km');
  await expect(page.getByText('Faltam 500 km', { exact: true })).toBeVisible();
  await expectAccessible(page);
  await page.goto('/avisos');
  const due = page.getByRole('listitem').filter({ hasText: 'Troca de óleo, Gol branco' });
  await due.getByRole('link', { name: /Registrar a troca/ }).click();
  const record = page.getByRole('button', { name: 'Registrar abastecimento, troca ou km' });
  await record.click();
  await page.getByRole('dialog').getByText('Troca', { exact: true }).click();
  await expect(page.getByLabel('O que foi trocado?')).toContainText('Troca de óleo');
  await expect(page.getByRole('group', { name: 'De onde sai o dinheiro?' })).toBeVisible();
  await expectAccessible(page);
  await page.getByText('Registrar o valor no Financeiro').click();
  await page.getByLabel('Km do painel').fill('50100');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Faltam 10.000 km', { exact: true })).toBeVisible();
  await record.click();
  await page.getByLabel('Km do painel').fill('50150');
  await page.getByLabel('Quantos litros?').fill('40');
  await page.getByLabel('Valor pago').fill('280');
  await expectAccessible(page);
  await page.getByText('Registrar o valor no Financeiro').click();
  await page.getByRole('button', { name: 'Salvar' }).click();
  // R$ 7,00 o litro, a 10 km por litro.
  await expect(perKm).toContainText('R$ 0,772');
  await expect(row('Abastecimento')).toContainText('R$ 280,00');
  await expectAccessible(page);

  // Seguro, IPVA e desvalorização: R$ 6.000,00 por ano em 20.000 km são R$ 0,30 por km.
  await expect(perKm).toContainText('ainda não entram nesta conta');
  await page.getByRole('button', { name: 'Informar custos do ano' }).click();
  await page.getByLabel('Seguro, por ano').fill('2.400');
  await page.getByLabel('IPVA, por ano').fill('1.200');
  await page.getByLabel('Quanto pagou no veículo').fill('50.000');
  await page.getByLabel('Quantos km roda por ano').fill('20.000');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Para a desvalorização, informe' }),
  ).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('Por quanto espera vender').fill('38.000');
  await page.getByLabel('Daqui a quantos anos').fill('5');
  await page.getByRole('button', { name: 'Salvar' }).click();
  const yearly = page.getByRole('region', { name: 'Custos do ano' });
  await expect(yearly).toContainText('DesvalorizaçãoR$ 2.400,00');
  await expect(yearly).toContainText('Total por anoR$ 6.000,00');
  await expect(perKm).toContainText('R$ 1,072');
  await expect(perKm).toContainText('Só quando roda (variável)R$ 0,772');
  await expect(perKm).toContainText('R$ 6.000,00 por ano, em 20.000 km. Km que você informou.');
  await expectAccessible(page);

  // Financiamento de R$ 100,00 e salário de R$ 400,00 por mês somam outros R$ 6.000,00.
  await yearly.getByRole('button', { name: /^Editar/ }).click();
  for (const [index, { kind, amount }] of [
    { kind: 'Financiamento', amount: '100' },
    { kind: 'Salário e encargos', amount: '' },
  ].entries()) {
    await page.getByRole('button', { name: 'Adicionar conta' }).click();
    const extra = page.getByRole('group', { name: `Conta ${index + 1}` });
    await extra.getByLabel('O que é?').selectOption(kind);
    await extra.getByLabel('Valor').fill(amount || '0');
  }
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Confira o valor de “Salário e encargos”' }),
  ).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('group', { name: 'Conta 2' }).getByLabel('Valor').fill('400');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(yearly).toContainText('Salário e encargos (R$ 400,00 por mês)R$ 4.800,00');
  await expect(yearly).toContainText('Total por anoR$ 12.000,00');
  await expect(perKm).toContainText('R$ 1,372');
  await expectAccessible(page);

  // Três combustíveis: o custo por km é o do mais usado, e a comparação mostra a economia.
  await page.goto('/vendas/veiculos');
  await car.getByRole('button', { name: /^Editar/ }).click();
  await page.getByLabel('Etanol').check();
  await page.getByLabel('Gás (GNV)').check();
  const fuelFields = (name: string) =>
    page.getByRole('dialog').getByRole('group', { name, exact: true });
  await fuelFields('Etanol').getByLabel('Quantos km faz por litro').fill('7');
  await fuelFields('Etanol').getByLabel('Preço do litro').fill('5,25');
  await fuelFields('Gás (GNV)').getByLabel('Quantos km faz por metro cúbico').fill('12');
  await fuelFields('Gás (GNV)').getByLabel('Preço do metro cúbico').fill('4,80');
  await expect(page.getByLabel('Qual você mais usa?')).toHaveValue('GASOLINE');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expectAccessible(page);
  await car.getByRole('link', { name: 'Custos, trocas e km' }).click();
  const comparison = page.getByRole('region', { name: 'Qual combustível compensa' });
  await expect(comparison).toContainText('Gás (GNV) é o mais barato por km hoje.');
  await expect(comparison).toContainText('Em um ano, economiza cerca de R$ 6.000,00.');
  await expect(comparison).toContainText('Gasta mais R$ 0,05 por km no lugar de gasolina');
  await expect(perKm).toContainText('Gasolina, o mais usado');
  await expectAccessible(page);
  await record.click();
  await page.getByLabel('Qual combustível?').selectOption('Gás (GNV)');
  await page.getByLabel('Quantos metros cúbicos?').fill('10');
  await page.getByLabel('Valor pago').fill('45');
  await page.getByLabel('Km do painel').fill('50.200');
  await page.getByText('Registrar o valor no Financeiro').click();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(row('Abastecimento: Gás (GNV)')).toContainText('10 m³');

  // A gasolina tem custo, mas não saldo.
  await page.goto('/vendas/produtos');
  await page.getByRole('button', { name: 'Novo produto ou serviço' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Gasolina');
  await page.getByRole('checkbox', { name: 'Controlar estoque' }).uncheck();
  await expect(page.getByLabel(/^Avisar/)).toHaveCount(0);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await row('Gasolina').getByRole('link').first().click();
  await expect(page.getByRole('region', { name: 'Estoque', exact: true })).toContainText(
    'Você escolheu não controlar o estoque',
  );
  await expect(page.getByRole('region', { name: 'Previsão' })).toHaveCount(0);
  await expectAccessible(page);

  await page.goto('/vendas/novo');
  await page.getByLabel(/^Cliente/).selectOption('Cliente do Orçamento');
  await expect(page.getByLabel('Veículo da viagem')).toHaveCount(0);
  await page.getByLabel('Escolher da sua lista').selectOption('Viagem');
  await page.getByLabel('Quantidade (km)').fill('100');
  await expect(page.getByLabel('Veículo da viagem')).toContainText('Gol branco');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar orçamento' }).click();
  const profit = page.getByRole('region', { name: 'Custo e lucro' });
  await expect(profit).toContainText('CustoR$ 137,20R$ 1,372');
  await expect(profit).toContainText('LucroR$ 212,80R$ 2,128');
  await expectAccessible(page);
  await page.emulateMedia({ media: 'print' });
  await expect(profit).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  await page.goto('/vendas/estoque');
  await expect(page.getByRole('region', { name: 'Avisos do estoque' })).toContainText(
    'FarinhaFalta: 0,2 kg',
  );
  await page.getByRole('link', { name: 'Ver a previsão' }).click();
  await expect(page.getByText('Ainda é cedo para calcular.')).toBeVisible();
  await expectAccessible(page);
  await page.goBack();
  await page.getByRole('link', { name: 'Farinha', exact: true }).click();
  await page.getByRole('link', { name: 'Venda do orçamento 1' }).click();
  await expect(paper).toBeVisible();

  // Compras: o sistema monta o pedido, a pessoa confere, e o que chega entra no estoque.
  await page.goto('/painel');
  // O sino abre a lista por cima da tela, sem passar do espaço, e fecha com Esc.
  const bell = page.getByRole('button', { name: /^Avisos \d+$/ });
  const notices = page.getByRole('dialog', { name: 'Avisos' });
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ ...viewport, height: 360 });
  await bell.click();
  await expect(notices).toContainText('FarinhaFalta: 0,2 kg.');
  await expect(notices.getByRole('link', { name: 'Ver a página de avisos' })).toBeInViewport({
    ratio: 1,
  });
  await expectAccessible(page, '[role="dialog"]');
  await page.keyboard.press('Escape');
  await expect(notices).toBeHidden();
  await expect(bell).toBeFocused();
  await page.setViewportSize(viewport);
  await expectAccessible(page);
  await bell.click();
  await notices
    .getByRole('link', { name: /^Farinha/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Farinha' })).toBeVisible();
  await expect(notices).toBeHidden();
  await bell.click();
  await notices.getByRole('link', { name: 'Ver a página de avisos' }).click();
  await expect(page.getByRole('region', { name: 'Em falta' })).toContainText(
    'FarinhaFalta: 0,2 kg.',
  );
  await expect(page.getByRole('region', { name: 'Cadastros para conferir' })).toContainText(
    'Sem fornecedor',
  );
  await expectAccessible(page);
  await page.getByRole('link', { name: /^Conferir o pedido: Comprar sem/ }).click();
  await expect(page.getByLabel('Quantidade')).toHaveValue('0,2');

  // A busca geral junta cadastros, vendas, dinheiro e telas, e abre a lista já filtrada.
  if (isPhone) await page.getByRole('link', { name: 'Buscar', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Buscar em todo o sistema' }).fill('orcamento 1');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/busca?q=orcamento+1');
  await expect(page.getByRole('region', { name: 'Orçamentos' })).toContainText('Orçamento 1');
  await expectAccessible(page);
  await page
    .getByRole('region', { name: 'Entradas e saídas' })
    .getByRole('link', { name: 'Venda do orçamento 1' })
    .click();
  await expect(search).toHaveValue('Venda do orçamento 1');
  await expect(row('Venda do orçamento 1')).toHaveCount(1);
  await page.goto('/busca?q=fluxo');
  await expect(page.getByRole('region', { name: 'Telas' })).toContainText('Fluxo de caixa');
  await page.goto('/busca?q=nadaparecido');
  await expect(page.getByText('Nada encontrado para “nadaparecido”.')).toBeVisible();

  await page.goto('/painel');
  await page.getByRole('link', { name: 'Ver o que comprar' }).click();
  await expect(page.getByRole('region', { name: 'Para comprar agora' })).toContainText(
    'Farinha0,2 kg',
  );
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Conferir o pedido' }).click();
  await expect(page.getByLabel('Quantidade')).toHaveValue('0,2');
  await page.getByRole('button', { name: 'Novo fornecedor' }).click();
  const supplier = page.getByRole('dialog', { name: 'Novo fornecedor' });
  await supplier.getByLabel('Nome').fill('Atacado Fictício');
  await supplier.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(supplier).toBeHidden();
  await page.getByLabel('Quantidade').fill('5');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar pedido' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedido de compra 1');
  const order = page.getByRole('article', { name: 'Pedido para o fornecedor' });
  await expect(order).toContainText('Atacado Fictício');
  await expect(order).toContainText('Farinha5 kg');
  await expect(page.getByRole('button', { name: 'Enviar ao fornecedor' })).toBeVisible();
  await expectAccessible(page);
  await page.goto('/vendas/compras');
  await expect(page.getByText('Nada faltando.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Pedido 1', exact: true }).click();
  await page.getByRole('button', { name: 'A compra chegou' }).click();
  await page.getByLabel('Farinha').fill('4,5');
  await page.getByLabel('Valor da compra (R$)').fill('31,40');
  await page.getByText('Ainda não paguei').click();
  await expectAccessible(page);
  await page.getByLabel('Vencimento', { exact: true }).fill('2090-01-10');
  await page.getByRole('button', { name: 'Colocar no estoque' }).click();
  await expect(page.getByText('já está no estoque')).toBeVisible();
  await expect(order).toContainText('(chegou 4,5 kg)');
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Ver no Financeiro' }).click();
  await expect(row('Pedido de compra 1')).toContainText('31,40');
  await page.goto('/vendas/produtos');
  const flour = row('Farinha');
  await expect(flour).toContainText('4,3 kg');
  await search.fill('atacado');
  await expect(page.getByRole('rowheader')).toHaveText(['Farinha']);
  await page.goto('/vendas/compras/nova');
  await page.getByLabel('Produto ou insumo').selectOption('Farinha');
  await page.getByLabel('Quantidade').fill('1');
  await page.getByRole('button', { name: 'Salvar pedido' }).click();
  await page.getByRole('button', { name: 'Cancelar o pedido 2' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Este pedido foi cancelado.')).toBeVisible();
  // Cada fornecedor vende na embalagem dele, e o estoque recebe em unidades.
  await page.goto('/vendas/produtos');
  await page.getByRole('button', { name: 'Novo produto ou serviço' }).click();
  await page.getByLabel('Eu vendo este item').uncheck();
  await page.getByLabel('Nome', { exact: true }).fill('Leite condensado');
  await page.getByLabel('Quanto vem em cada unidade, se quiser').fill('300');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await page
    .getByRole('link', { name: 'Estoque, ficha técnica e fornecedores de Leite condensado' })
    .click();
  await page.getByRole('button', { name: 'Adicionar fornecedor' }).click();
  await page.getByRole('button', { name: 'Novo fornecedor' }).click();
  await supplier.getByLabel('Nome').fill('Mercado 1');
  await supplier.getByLabel('Se é fornecedor: pedido mínimo em reais').fill('200');
  await supplier.getByLabel('Se é fornecedor: frete em reais').fill('15');
  await expectAccessible(page);
  await supplier.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(supplier).toBeHidden();
  await page.getByLabel('Qual embalagem?').fill('caixa');
  await page.getByLabel('Quantas unidades vêm dentro?').fill('12');
  await expect(page.getByText('Cada caixa que chegar soma 12 un no estoque.')).toBeVisible();
  await page.getByLabel('Preço de cada embalagem em reais, se souber').fill('72');
  await page.getByLabel('Entrega em quantos dias, se souber').fill('3');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  const offers = page.getByRole('region', { name: 'Fornecedores' });
  await expect(offers).toContainText('Vende em caixa (12 un)');
  await expect(offers).toContainText('R$ 72,00, ou R$ 6,00 por un');
  await page.getByRole('button', { name: 'Adicionar fornecedor' }).click();
  await page.getByLabel('Fornecedor', { exact: true }).selectOption('Atacado Fictício');
  await page.getByText('Por unidade').click();
  await page.getByLabel('Preço de cada unidade em reais, se souber').fill('5,90');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(offers.getByRole('listitem').filter({ hasText: 'Atacado' })).toContainText(
    'Menor preço',
  );
  await expect(offers.getByRole('listitem').filter({ hasText: 'Mercado 1' })).toContainText(
    'Principal',
  );
  await expectAccessible(page);

  await page.goto('/vendas/compras/nova');
  await page.getByLabel('Produto ou insumo').selectOption('Leite condensado');
  await page.getByLabel('Quantidade').fill('20');
  // Ao escolher o fornecedor, as 20 unidades viram caixas fechadas.
  await page.getByLabel('Fornecedor, se quiser').selectOption('Mercado 1');
  await expect(page.getByLabel('Quantidade')).toHaveValue('2');
  await expect(page.getByText('Entra no estoque: 24 un.')).toBeVisible();
  await expect(page.getByText('Total previsto: R$ 159,00')).toBeVisible();
  await expect(page.getByText('Faltam R$ 56,00.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar pedido' }).click();
  await expect(order).toContainText('2 × caixa (12 un cada)');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'A compra chegou' }).click();
  await expect(page.getByLabel('Valor da compra (R$)')).toHaveValue('159,00');
  await page.getByLabel('Registrar o valor no Financeiro').click();
  await page.getByRole('button', { name: 'Colocar no estoque' }).click();
  await expect(page.getByText('já está no estoque')).toBeVisible();
  await page.goto('/vendas/produtos');
  await expect(row('Leite condensado')).toContainText('24 un');

  // O que é cadastrado em litro se compra em galão ou solto, e o estoque fica em litros.
  await page.getByRole('button', { name: 'Novo produto ou serviço' }).click();
  await page.getByLabel('Eu vendo este item').uncheck();
  await page.getByLabel('Nome', { exact: true }).fill('Gasolina comum');
  await page.getByLabel('Medido em').selectOption('Litro (L)');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar e completar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gasolina comum');
  await expect(offers).toContainText('o estoque recebe em litros.');
  await page.getByRole('button', { name: 'Adicionar fornecedor' }).click();
  await page.getByLabel('Fornecedor', { exact: true }).selectOption('Mercado 1');
  await page.getByLabel('Qual embalagem?').fill('galão');
  await page.getByLabel('Quantas unidades vêm dentro?').fill('1');
  await page.getByLabel('De quanto é cada uma?').fill('20');
  await expect(page.getByText('Cada galão que chegar soma 20 L no estoque.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(offers).toContainText('Vende em galão (20 L)');
  await page.getByRole('button', { name: 'Atualizar estoque' }).click();
  await page.getByLabel('Quanto tem agora?').fill('45,123');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(stock).toContainText('45,123 L');
  await page.goto('/vendas/00000000-0000-4000-8000-000000000000');
  await expect(page.getByRole('heading', { name: 'Não encontramos esta página' })).toBeVisible();
  await expectAccessible(page);

  if (!isPhone) await page.getByRole('link', { name: 'Configurações', exact: true }).click();
  await page.getByRole('link', { name: 'Conta', exact: true }).focus();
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
  await page.getByRole('link', { name: 'Baixar ou excluir meus dados' }).click();
  await expect(page).toHaveURL('/meus-dados');
  await expect(page.getByRole('button', { name: 'Baixar meus dados' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pedir a exclusão' })).toBeVisible();
  await expectAccessible(page);
  setContract(email, '--recursos', 'financeiro,fiscal');
  await page.goto('/sem-contrato');
  await expect(page).toHaveURL('/painel');
  await page.goto('/conta');
  await expect(page.getByText('Sem prazo para acabar.')).toBeVisible();

  await page.getByRole('link', { name: 'Baixar ou excluir meus dados' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Seus dados');
  await expectAccessible(page);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar meus dados' }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toMatch(/^eloideerp-dados-\d{4}-\d{2}-\d{2}\.json$/);
  expect(await readFile(await file.path(), 'utf8')).toContain(email);
  await expect(page.getByText('O arquivo está nos downloads')).toBeVisible();

  await page.getByRole('button', { name: 'Pedir a exclusão' }).click();
  await page.getByRole('button', { name: 'Confirmar pedido' }).click();
  // Sem marcar a caixa, o navegador não envia.
  await expect(page.getByText('Pedido feito em')).toBeHidden();
  await page.getByLabel('Já baixei a cópia de que preciso.').check();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirmar pedido' }).click();
  await expect(page.getByText('Pedido feito em')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Desistir do pedido' }).click();
  await page.getByRole('button', { name: 'Confirmar desistência' }).click();
  await expect(page.getByRole('button', { name: 'Pedir a exclusão' })).toBeVisible();

  await trail.getByRole('link', { name: 'Conta' }).click();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page).toHaveURL('/entrar');
  for (const path of [
    '/painel',
    '/empresa',
    '/financeiro',
    '/financeiro/cadastros',
    '/financeiro/titulos',
    '/financeiro/cartoes',
    '/financeiro/fixas',
    '/financeiro/notas',
    '/financeiro/notas/importar',
    '/financeiro/clientes',
    '/financeiro/fornecedores',
    '/financeiro/categorias',
    '/financeiro/fluxo',
    '/financeiro/resultado',
    '/vendas',
    '/vendas/novo',
    '/vendas/produtos',
    '/vendas/estoque',
    '/vendas/notas',
    '/vendas/notas/nova',
    '/vendas/veiculos',
    '/vendas/estoque/previsao',
    '/avisos',
    '/busca',
    '/vendas/compras',
    '/vendas/compras/nova',
    '/agenda',
    '/contratos',
    '/fiscal',
    '/fiscal/obrigacoes',
    '/conta',
    '/conta/dados',
    '/meus-dados',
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
