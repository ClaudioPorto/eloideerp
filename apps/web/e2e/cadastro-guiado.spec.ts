import { expect, type Page, test } from '@playwright/test';
import { todayInBrazil } from '../src/lib/dates';
import { expectAccessible } from './accessible';
import { createAccount, createUser } from './account';

/** Um dia de pagamento que não é hoje: nada é reservado durante o teste. */
const OTHER_DAY = todayInBrazil().endsWith('-15') ? 16 : 15;

const title = (page: Page) => page.getByRole('heading', { level: 1 });
/** Segue para a próxima etapa. Na empresa nova, nada é salvo ainda, e o botão diz só isso. */
const save = (page: Page) =>
  page.getByRole('button', { name: /^(Salvar e continuar|Continuar)$/ }).click();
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

test('motorista de aplicativo: preenche tudo, confere e só então salva', async ({ page }) => {
  await createUser(page);
  const memberships = async () =>
    ((await (await page.request.get('/api/v1/me')).json()) as { memberships: unknown[] })
      .memberships;
  // Nos testes, a API não consulta serviços externos: a resposta é fictícia.
  await page.route('**/companies/lookup', (route) =>
    route.fulfill({
      json: {
        ...{ legalName: 'Motorista Fictício', tradeName: null },
        ...{ isMei: true, meiSince: '2024-03-15', activities: [] },
      },
    }),
  );
  // Trocar de etapa não busca a página de novo: ela ficaria sem título por um instante.
  const refetched: string[] = [];
  page.on('request', (request) => {
    if (/\/cadastrar-empresa\?.*_rsc=/.test(request.url())) refetched.push(request.url());
  });
  await page.goto('/cadastrar-empresa');
  await page.getByLabel('CNPJ').fill('12ABC34501DE35');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText('Achamos a empresa')).toBeVisible();
  await expect(page.getByLabel('Nome empresarial')).toHaveValue('Motorista Fictício');
  await expect(page.getByLabel('MEI desde')).toHaveValue('2024-03-15');
  await expectAccessible(page);
  await save(page);

  await expect(page).toHaveURL('/cadastrar-empresa?etapa=ramo');
  await expectAccessible(page);
  // CNAE 4923-0/02, pelo código. Só depois dele o guia sabe quantas etapas são.
  await chooseActivity(page, '4923-0/02', 'locação de automóveis com motorista');

  await expect(title(page)).toHaveText('Quanto você quer ganhar?');
  await expect(page.getByText('Etapa 3 de 10')).toBeVisible();
  await page.goBack();
  await expect(title(page)).toHaveText('O que a sua empresa faz?');
  await page.goForward();
  await expect(title(page)).toHaveText('Quanto você quer ganhar?');
  // O dono do MEI também é o colaborador: o nome vem da empresa, e a função, do ramo.
  await expect(page.getByLabel('Seu nome')).toHaveValue('Motorista Fictício');
  await expect(page.getByLabel('O que você faz na empresa')).toHaveValue('Motorista');
  await page.getByLabel('Seu CPF').fill('529.982.247');
  await page.getByLabel('Em que dia do mês você recebe').fill(String(OTHER_DAY));
  await page.getByLabel('Seu salário').fill('3.000');
  await page.getByLabel('Quantos dias trabalha por mês').fill('20');
  // Cada encargo aparece com o seu valor.
  await expect(page.getByText('13º salário, por mês').locator('..')).toContainText('R$ 272,73');
  await expect(page.getByText('Férias e um terço').locator('..')).toContainText('R$ 363,64');
  await expect(page.getByText('DAS do MEI', { exact: true })).toBeVisible();
  await expectAccessible(page);
  await save(page);
  await expect(problem(page, 'Confira o CPF')).toBeVisible();
  await page.getByLabel('Seu CPF').fill('529.982.247-25');
  await save(page);

  await expect(title(page)).toHaveText('Qual é o seu veículo?');
  // Os custos dependem do veículo: o guia pede ele antes.
  await page.goto('/cadastrar-empresa?etapa=custos-do-ano');
  await expect(title(page)).toHaveText('Qual é o seu veículo?');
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
  await expect(problem(page, 'Pneus: o km da última troca não pode passar')).toBeVisible();
  await row('Pneus').getByLabel('Km da última troca').fill('40000');
  await save(page);
  await expect(problem(page, 'Velas: informe quanto custa')).toBeVisible();
  await row('Outro item 1').getByLabel('Quanto custa').fill('100');
  await row('Outro item 1').getByLabel('Dura quantos km').fill('20000');
  await save(page);

  await expect(title(page)).toHaveText('Quanto ele custa por ano?');
  // 0,50 do etanol, 0,02 do óleo, 0,04 dos pneus e 0,005 das velas.
  const perKm = page.getByText('Cada km custa').locator('..');
  await expect(perKm).toContainText('R$ 0,565');
  await page.getByLabel('Seguro, por ano').fill('2.400');
  await page.getByLabel('IPVA, por ano').fill('1.600');
  await page.getByLabel('Quantos km roda por dia').fill('150');
  await expect(page.getByText('36.000 km por ano')).toBeVisible();
  // O salário vem do cadastro da empresa, com cada encargo separado.
  await page.getByRole('button', { name: 'Adicionar conta' }).click();
  await row('Conta 1').getByLabel('O que é?').selectOption('Salário');
  await expect(row('Conta 1')).toContainText('SalárioR$ 3.000,00');
  await expect(row('Conta 1')).toContainText('R$ 272,73');
  // O financiamento já começou: o sistema segue da próxima parcela.
  await page.getByRole('button', { name: 'Adicionar conta' }).click();
  await row('Conta 2').getByLabel('Valor da parcela').fill('900');
  await row('Conta 2').getByLabel('Vencimento da próxima parcela').fill(todayInBrazil());
  await row('Conta 2').getByLabel('Total de parcelas').fill('48');
  await row('Conta 2').getByLabel('Parcelas já pagas').fill('48');
  await expectAccessible(page);
  await save(page);
  await expect(problem(page, 'precisam ser menos que o total')).toBeVisible();
  await row('Conta 2').getByLabel('Parcelas já pagas').fill('12');
  await expect(row('Conta 2')).toContainText('A próxima é a parcela 13 de 48');
  await expect(row('Conta 2')).toContainText('Falta pagar R$ 32.400,00');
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
  // O DAS já está entre os encargos. Quem prefere pagar como conta fixa ainda pode.
  await expect(row('DAS do MEI')).toHaveCount(0);
  await page.getByRole('button', { name: 'Adicionar outra conta' }).click();
  await row('Outra conta 1').getByLabel('Que conta é?').fill('Guia do DAS');
  await row('Outra conta 1').getByLabel('Valor por mês').fill('90');
  await row('Outra conta 1').getByLabel('Vence no dia').fill('20');
  // O seguro já está nos custos do ano.
  await expect(row('Seguro do veículo')).toHaveCount(0);
  await expectAccessible(page);
  await save(page);

  await expect(title(page)).toHaveText('Confira e salve');
  await expect(page.getByRole('main').getByText('Falta', { exact: true })).toHaveCount(0);
  // R$ 190 de contas, R$ 900 da parcela, R$ 333,33 do veículo, R$ 636,37 de encargos e R$ 3.000, em 20 dias. O DAS não
  // entra duas vezes. Os 150 km do dia custam mais R$ 84,75.
  const goal = page.getByRole('region', { name: 'Sua meta do dia' });
  await expect(goal).toContainText('R$ 5.059,70');
  await expect(goal).toContainText('R$ 252,98');
  await expect(goal).toContainText('R$ 337,7');
  await expectAccessible(page);

  // Até aqui, nada foi salvo, e recarregar não perde o que foi preenchido.
  expect(await memberships()).toHaveLength(0);
  expect(refetched).toEqual([]);
  await page.reload();
  await expect(title(page)).toHaveText('Confira e salve');
  // Dá para voltar, conferir e tirar o que entrou errado.
  await page.getByRole('main').getByRole('link', { name: 'Custos por km' }).first().click();
  await page.getByRole('button', { name: 'Tirar Velas' }).click();
  await expect(page.getByText('Velas')).toHaveCount(0);
  await page.goto('/cadastrar-empresa?etapa=pronto');

  // Uma falha no meio diz onde foi, e tentar de novo continua daí.
  await page.route('**/financial-accounts', (route) => route.abort(), { times: 1 });
  await page.getByRole('button', { name: 'Salvar e começar a usar' }).click();
  await expect(problem(page, 'Dinheiro: Sem conexão')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Corrigir em Onde fica o dinheiro' })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar e começar a usar' }).click();

  await expect(page).toHaveURL('/primeiros-passos/pronto');
  await expect(title(page)).toHaveText('Tudo pronto para começar');
  expect(await memberships()).toHaveLength(1);
  // A conta da API é a mesma que a pessoa conferiu.
  await expect(goal).toContainText('R$ 5.059,70');
  await expect(goal).toContainText('R$ 252,98');
  await expect(page.getByRole('main').getByText('Falta', { exact: true })).toHaveCount(0);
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
  await expect(page.getByText('Disponível hoje', { exact: true }).locator('..')).toContainText(
    'R$ 1.384,56',
  );
  await expect(page.getByText(/Termine o cadastro/)).toHaveCount(0);
  // O dono já está entre os colaboradores.
  await page.goto('/colaboradores');
  const owner = page.getByRole('main').getByRole('row').filter({ hasText: 'Motorista Fictício' });
  await expect(owner).toContainText('Dono do MEI');
  await page.goto('/financeiro/categorias');
  await expect(page.getByRole('rowheader', { name: 'Lavagem' })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: 'Outras despesas' })).toHaveCount(0);
  await page.goto('/fiscal');
  await expect(page.getByRole('button', { name: 'Mudar classificação de Corridas' })).toBeVisible();
  await page.goto(`/vendas/turnos?mes=${todayInBrazil().slice(0, 7)}`);
  await expect(page.getByRole('region', { name: 'Meta' })).toContainText('R$ 252,98');
});

test('salão de beleza: sem veículo e com o que pulou no resumo', async ({ page }) => {
  await createAccount(page);
  await page.goto('/primeiros-passos');
  await chooseActivity(page, 'salao de beleza', 'Cabeleireiros');

  await expect(title(page)).toHaveText('Quanto você quer ganhar?');
  await expect(page.getByText('Etapa 2 de 5')).toBeVisible();
  await page.getByRole('link', { name: 'Não sei agora' }).click();
  await expect(title(page)).toHaveText('Onde fica o dinheiro da empresa?');
  await page.goto('/primeiros-passos/pronto');
  await expect(title(page)).toHaveText('Falta pouco para começar');
  await expectAccessible(page);
  await page.getByRole('main').getByRole('link', { name: 'Onde fica o dinheiro' }).first().click();
  await page.getByRole('group', { name: 'Dinheiro em mãos' }).getByLabel('Quanto tem').fill('0');
  await save(page);
  await expect(page.getByLabel('No limite do MEI, Serviços conta como')).toHaveValue('SERVICE');
  await save(page);
  await page.getByRole('link', { name: 'Pular esta etapa' }).click();
  await expect(title(page)).toHaveText('Já dá para começar');
  await expect(page.getByRole('link', { name: 'Baixe o app oMotora' })).toHaveCount(0);
});
