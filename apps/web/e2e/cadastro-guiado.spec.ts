import { expect, type Page, test } from '@playwright/test';
import { todayInBrazil } from '../src/lib/dates';
import { expectAccessible } from './accessible';
import { createAccount, createUser } from './account';

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const save = (page: Page) => page.getByRole('button', { name: 'Salvar e continuar' }).click();
const problem = (page: Page, message: string) =>
  page.getByRole('main').getByRole('alert').filter({ hasText: message });

/** Procura e escolhe a atividade, e segue. */
async function chooseActivity(page: Page, query: string, name: string) {
  await expect(title(page)).toHaveText('O que a sua empresa faz?');
  await page.getByLabel('Incluir uma atividade').fill(query);
  await page.getByRole('button', { name: 'Procurar' }).click();
  await page.getByRole('group', { name: 'Atividades encontradas' }).getByText(name).first().click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Principal' })).toContainText(name);
  await page.getByRole('link', { name: 'Continuar', exact: true }).click();
}

test('motorista de aplicativo: do CNPJ ao primeiro turno', async ({ page }) => {
  await createUser(page);
  // Nos testes, a API não consulta serviços externos: a resposta é fictícia.
  await page.route('**/companies/lookup', (route) =>
    route.fulfill({
      json: {
        ...{ legalName: 'Motorista Fictício', tradeName: null },
        ...{ isMei: true, meiSince: '2024-03-15' },
      },
    }),
  );
  await page.goto('/cadastrar-empresa');
  await page.getByLabel('CNPJ').fill('12ABC34501DE35');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText('Achamos a empresa')).toBeVisible();
  await expect(page.getByLabel('Nome empresarial')).toHaveValue('Motorista Fictício');
  await expect(page.getByLabel('MEI desde')).toHaveValue('2024-03-15');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Cadastrar empresa' }).click();

  await expect(page).toHaveURL('/primeiros-passos/ramo');
  await expectAccessible(page);
  // CNAE 4923-0/02, pelo código. Só depois dele o guia sabe quantas etapas são.
  await chooseActivity(page, '4923-0/02', 'locação de automóveis com motorista');

  await expect(title(page)).toHaveText('Qual é o seu veículo?');
  await expect(page.getByText('Etapa 2 de 8')).toBeVisible();
  // Os custos dependem do veículo: o guia pede ele antes.
  await page.goto('/primeiros-passos/custos-do-ano');
  await expect(page).toHaveURL('/primeiros-passos/veiculo');
  await page.getByLabel('Nome').fill('Gol branco');
  await page.getByLabel('Km do painel hoje').fill('52.300');
  await page.getByRole('checkbox', { name: 'Etanol' }).check();
  await page.getByLabel('Qual você mais usa?').selectOption('Etanol');
  await expectAccessible(page);
  await save(page);

  await expect(title(page)).toHaveText('Quanto ele gasta de combustível?');
  const ethanol = page.getByRole('group', { name: 'Etanol' });
  await ethanol.getByLabel('Quantos km faz por litro').fill('8');
  await ethanol.getByLabel('Preço do litro').fill('4,00');
  await expectAccessible(page);
  await save(page);

  await expect(title(page)).toHaveText('O que se gasta com os km?');
  await expect(page.getByText('Cada km custa').locator('..')).toContainText('R$ 0,50');
  await save(page);
  await expect(problem(page, 'Preencha o preço de pelo menos um item')).toBeVisible();
  const row = (name: string) => page.getByRole('group', { name });
  await row('Troca de óleo e filtro').getByLabel('Quanto custa').fill('200');
  await row('Pneus').getByLabel('Quanto custa').fill('500');
  await row('Pneus').getByLabel('Km da última troca').fill('60000');
  await page.getByRole('button', { name: 'Adicionar outro item' }).click();
  await row('Outro item 1').getByLabel('O que é?').fill('Velas');
  await expectAccessible(page);
  await save(page);
  await expect(problem(page, 'Velas: informe quanto custa')).toBeVisible();
  await row('Outro item 1').getByLabel('Quanto custa').fill('100');
  await row('Outro item 1').getByLabel('Dura quantos km').fill('20000');
  await save(page);
  // O óleo foi salvo e sai do formulário; o km dos pneus passa do painel.
  await expect(problem(page, 'Pneus: ')).toBeVisible();
  const done = page.getByRole('region', { name: 'Já cadastrado' });
  await expect(done).toContainText('Troca de óleo e filtro');
  await expect(row('Troca de óleo e filtro')).toBeHidden();
  await row('Pneus').getByLabel('Km da última troca').fill('40000');
  await save(page);

  await expect(title(page)).toHaveText('Quanto ele custa por ano?');
  // 0,50 do etanol, 0,02 do óleo, 0,04 dos pneus e 0,005 das velas.
  const perKm = page.getByText('Cada km custa').locator('..');
  await expect(perKm).toContainText('R$ 0,565');
  await page.getByLabel('Seguro, por ano').fill('2.400');
  await page.getByLabel('IPVA, por ano').fill('1.600');
  await page.getByLabel('Quantos km roda por ano').fill('40000');
  await expectAccessible(page);
  await save(page);

  await expect(title(page)).toHaveText('Onde fica o dinheiro da empresa?');
  await save(page);
  await expect(problem(page, 'Preencha o dinheiro em mãos ou um banco')).toBeVisible();
  await row('Dinheiro em mãos').getByLabel('Quanto tem').fill('150');
  await row('Banco').getByLabel('Nome do banco').fill('Banco Fictício');
  await row('Banco').getByLabel('Quanto tem').fill('1.234,56');
  await row('Cartão de crédito').getByLabel('Nome do cartão').fill('Cartão Fictício');
  await expectAccessible(page);
  await save(page);
  await expect(problem(page, 'Complete o nome, o fechamento')).toBeVisible();
  await page.getByLabel('Dia do fechamento').fill('3');
  await page.getByLabel('Dia do vencimento').fill('10');
  await save(page);

  await expect(title(page)).toHaveText('De onde vem e para onde vai o dinheiro?');
  await expect(page.getByLabel('No limite do MEI, Corridas conta como')).toHaveValue('SERVICE');
  await page.getByRole('checkbox', { name: 'Outras despesas' }).uncheck();
  await page.getByRole('button', { name: 'Adicionar outra despesa' }).click();
  await page.getByLabel('Outra despesa 1').fill('Lavagem');
  await expectAccessible(page);
  await save(page);

  await expect(title(page)).toHaveText('O que você paga todo mês?');
  await row('Celular e internet').getByLabel('Valor por mês').fill('100');
  await save(page);
  await expect(problem(page, 'informe o dia do vencimento')).toBeVisible();
  await row('Celular e internet').getByLabel('Vence no dia').fill('10');
  await page.getByLabel('Quanto quer ganhar por mês').fill('3.900');
  await page.getByLabel('Quantos dias trabalha por mês').fill('20');
  await expectAccessible(page);
  await save(page);

  await expect(title(page)).toHaveText('Tudo pronto para começar');
  await expect(page.getByRole('main').getByText('Falta', { exact: true })).toHaveCount(0);
  await expect(perKm).toContainText('R$ 0,665');
  await expect(page.getByRole('link', { name: 'Baixe o app oMotora' })).toBeVisible();
  await expectAccessible(page);

  // Voltar mostra o que foi salvo, e salvar de novo não duplica nem apaga.
  await page.goto('/primeiros-passos/veiculo');
  await expect(page.getByLabel('Nome')).toHaveValue('Gol branco');
  await page.getByLabel('Placa').fill('ABC1D23');
  await save(page);
  await expect(ethanol.getByLabel('Quantos km faz por litro')).toHaveValue('8');
  await page.goto('/primeiros-passos');
  await expect(page).toHaveURL('/primeiros-passos/pronto');

  // O sistema já funciona com o que o guia pediu.
  await page.getByRole('link', { name: 'Ir para o painel' }).click();
  await expect(page).toHaveURL('/painel');
  await expect(page.getByText('Saldo de hoje', { exact: true }).locator('..')).toContainText(
    'R$ 1.384,56',
  );
  await expect(page.getByText(/Termine o cadastro/)).toHaveCount(0);
  await page.goto('/financeiro/categorias');
  await expect(page.getByRole('rowheader', { name: 'Lavagem' })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: 'Outras despesas' })).toHaveCount(0);
  await page.goto('/fiscal');
  await expect(page.getByRole('button', { name: 'Mudar classificação de Corridas' })).toBeVisible();
  await page.goto(`/vendas/turnos?mes=${todayInBrazil().slice(0, 7)}`);
  // R$ 100 de contas e R$ 3.900 para a pessoa, em 20 dias.
  await expect(page.getByRole('region', { name: 'Meta' })).toContainText('R$ 200,00');
});

test('salão de beleza: sem veículo e com o que pulou no resumo', async ({ page }) => {
  await createAccount(page);
  await page.goto('/primeiros-passos');
  await chooseActivity(page, 'salao de beleza', 'Cabeleireiros');

  await expect(title(page)).toHaveText('Onde fica o dinheiro da empresa?');
  await expect(page.getByText('Etapa 2 de 4')).toBeVisible();
  await page.goto('/primeiros-passos/pronto');
  await expect(title(page)).toHaveText('Falta pouco para começar');
  await expectAccessible(page);
  await page.getByRole('main').getByRole('link', { name: 'Onde fica o dinheiro' }).first().click();
  await page.getByRole('group', { name: 'Dinheiro em mãos' }).getByLabel('Quanto tem').fill('0');
  await save(page);
  await expect(page.getByLabel('No limite do MEI, Serviços conta como')).toHaveValue('SERVICE');
  await save(page);
  await page.getByRole('link', { name: 'Pular esta etapa' }).click();
  await expect(title(page)).toHaveText('Tudo pronto para começar');
  await expect(page.getByRole('link', { name: 'Baixe o app oMotora' })).toHaveCount(0);
});
