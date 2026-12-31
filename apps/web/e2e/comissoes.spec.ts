import { expect, test } from '@playwright/test';
import { addDays, todayInBrazil } from '../src/lib/dates';
import { expectAccessible } from './accessible';
import { createAccount, post } from './account';

test('vínculo: comissão pela agenda, salário e aluguel do espaço', async ({ page }) => {
  const { companyId } = await createAccount(page);
  const today = todayInBrazil();
  for (const [name, kind] of [
    ['Pessoal', 'EXPENSE'],
    ['Aluguel de espaço', 'INCOME'],
  ]) {
    await post(page, `companies/${companyId}/financial-categories`, { name, kind });
  }
  await post(page, `companies/${companyId}/financial-accounts`, {
    ...{ name: 'Caixa', kind: 'CASH', openingBalance: '1000', openingDate: '2026-01-01' },
  });
  const save = async () => {
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  };

  // O vínculo diz o que mais perguntar.
  await page.goto('/colaboradores');
  await page.getByRole('button', { name: 'Novo colaborador' }).click();
  await page.getByLabel('Nome').fill('Bia Fictícia');
  const bond = page.getByLabel('Como trabalha com você');
  await bond.selectOption('Terceiro, aluga um espaço');
  await expect(page.getByLabel('O que aluga')).toBeVisible();
  await bond.selectOption('Terceiro, recebe comissão');
  await expect(page.getByLabel('O que aluga')).toBeHidden();
  await page.getByLabel('Comissão (%)').fill('12,5%');
  await expectAccessible(page);
  await save();
  const main = page.getByRole('main');
  await expect(main.getByRole('row').filter({ hasText: 'Bia' })).toContainText('Comissão de 12,5%');

  // O serviço atendido, com o valor, gera a comissão.
  await main.getByRole('link', { name: 'Ver agenda de Bia Fictícia' }).click();
  await page.getByRole('button', { name: 'Novo agendamento' }).click();
  await page.getByLabel('O que vai ser feito?').fill('Corte');
  await save();
  const week = page.getByRole('region', { name: 'Quadro da semana' });
  const openService = () => week.getByRole('button', { name: /Corte/ }).click();
  await openService();
  await page.getByRole('dialog').getByText('Atendido', { exact: true }).click();
  await page.getByLabel('Valor do serviço (R$), se quiser').fill('80,00');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar situação' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.goto('/colaboradores');
  await main.getByRole('link', { name: 'Bia Fictícia', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Bia Fictícia', level: 1 })).toBeVisible();
  const owed = page.getByRole('region', { name: 'Comissão a pagar' });
  await expect(owed).toContainText('R$ 10,00');
  const cost = page.getByRole('region', { name: 'Quanto custa por mês' });
  await expect(cost).toContainText('Custo estimado: R$ 10,00');
  await expect(main.getByRole('row').filter({ hasText: 'Corte' })).toContainText('R$ 80,00');
  await expectAccessible(page);
  // O terceiro diz quanto quer ganhar e vê quanto cobrar por hora.
  const hour = page.getByRole('region', { name: 'Valor da hora' });
  await hour.getByRole('button', { name: 'Calcular valor da hora' }).click();
  await page.getByLabel('Quanto quer ganhar por mês (R$)').fill('3.300,00');
  await page.getByLabel('Dias trabalhados no mês').fill('22');
  await page.getByLabel('Horas por dia').fill('7,5');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(hour).toContainText('R$ 20,00 ficam para a pessoa');
  await expect(hour).toContainText('Guia do MEI (DAS)');
  await expect(hour).toContainText('22 dias de 7,5 h');
  await expectAccessible(page);
  await hour.getByRole('button', { name: 'Refazer a conta' }).click();
  await page.getByLabel('Como a pessoa trabalha').selectOption('Autônomo, só com CPF');
  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(hour).toContainText('INSS (20%)');
  await owed.getByRole('button', { name: 'Pagar comissão' }).click();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Registrar no Financeiro' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(owed).toContainText('R$ 0,00');
  await expect(main.getByRole('row').filter({ hasText: 'Pago' })).toContainText('R$ 10,00');
  const collaboratorPage = page.url();
  await page.goto('/financeiro');
  await expect(main.getByText('Comissão de Bia Fictícia').first()).toBeVisible();

  // Paga, a conta não muda; desfeita, volta a esperar pagamento.
  await page.goto('/agenda');
  await openService();
  await expect(page.getByText('A comissão deste serviço já foi paga.')).toBeVisible();
  await page.goto(collaboratorPage);
  await main.getByRole('button', { name: /^Desfazer comissão/ }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(main.getByRole('row').filter({ hasText: 'Desfeito' })).toBeVisible();
  await expect(owed).toContainText('R$ 10,00');

  // Salário sai e aluguel do espaço entra, todo mês.
  const monthly = page.getByRole('region', { name: 'Todo mês' });
  const edit = async (choice: string) => {
    await main.getByRole('button', { name: 'Editar Bia Fictícia' }).click();
    await bond.selectOption(choice);
  };
  const register = async (label: string, amount: string) => {
    await monthly.getByRole('button', { name: label }).click();
    await page.getByLabel('Valor por mês (R$)').fill(amount);
    await page.getByLabel('Primeiro vencimento').fill(addDays(today, 5));
    await save();
    await expect(monthly.getByRole('button', { name: label })).toBeHidden();
  };
  await edit('CLT, com salário');
  await save();
  await expect(cost).toContainText('Registre o salário');
  await register('Registrar salário', '1.800,00');
  await expect(monthly).toContainText('Você paga R$ 1.800,00');
  // 1.800 + 10 de comissão, com 13º, férias, FGTS e INSS da empresa (MEI).
  await expect(cost).toContainText('Custo estimado: R$ 2.232,33');
  await expect(cost).toContainText('piso da categoria');
  await expectAccessible(page);
  await edit('Terceiro, aluga um espaço');
  await page.getByLabel('O que aluga').fill('Cadeira de corte');
  await save();
  await register('Registrar aluguel do espaço', '600,00');
  await expect(monthly).toContainText('Aluguel de Cadeira de corte, Bia Fictícia');
  await expect(monthly).toContainText('Você recebe R$ 600,00');

  await page.getByRole('link', { name: 'Ver o que está em aberto' }).click();
  await expect(main.getByRole('row').filter({ hasText: 'Salário de Bia' })).toBeVisible();
  await expect(main.getByRole('row').filter({ hasText: 'Aluguel de Cadeira' })).toBeVisible();
  await page.goto('/colaboradores');
  // O aluguel é receita: a pessoa saiu do custo da equipe.
  await expect(page.getByRole('region', { name: 'Custo da equipe por mês' })).toBeHidden();
  // Continua só em Colaboradores.
  await page.goto('/financeiro/clientes');
  await expect(page.getByText('Nenhum cliente cadastrado ainda.')).toBeVisible();
});
