import { expect, test } from '@playwright/test';
import { formatDate, todayInBrazil } from '../src/lib/dates';
import { expectAccessible } from './accessible';
import { createAccount, post } from './account';

test('dono do MEI: cadastro, dia do salário e dinheiro reservado para os encargos', async ({
  page,
}) => {
  const { companyId } = await createAccount(page);
  const today = todayInBrazil();
  await post(page, `companies/${companyId}/financial-accounts`, {
    ...{ name: 'Banco', kind: 'CHECKING', openingBalance: '500', openingDate: '2025-01-01' },
  });
  await page.goto('/colaboradores');
  await page.getByRole('link', { name: 'Cadastre-se como colaborador' }).click();
  // Sem o ramo, o guia pede ele antes.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('O que a sua empresa faz?');
  await page.goto('/empresa');
  await page.getByRole('button', { name: 'Informar salário e dias' }).click();
  await page.getByLabel('Seu nome').fill('Motorista Fictício');
  await page.getByLabel('Seu CPF').fill('529.982.247-25');
  await page.getByLabel('O que você faz na empresa').fill('Motorista');
  await page.getByLabel('Seu salário').fill('3.000');
  await page.getByLabel('Quantos dias trabalha por mês').fill('22');
  // Recebe hoje, se o dia existe em todos os meses.
  const day = Number(today.slice(8));
  await page.getByLabel('Em que dia do mês você recebe').fill(String(Math.min(day, 28)));
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.getByRole('link', { name: 'Ver o dia do pagamento e o dinheiro reservado' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Motorista Fictício');
  const charges = page.getByRole('region', { name: 'Encargos por mês' });
  await expect(charges).toContainText('13º salário, por mêsR$ 272,73');
  await expect(charges).toContainText('Férias e um terço, por mêsR$ 363,64');
  await expect(page.getByRole('button', { name: /Arquivar/ })).toHaveCount(0);
  await expectAccessible(page);

  // O salário é mudado aqui, não nas contas fixas.
  await page.goto('/financeiro/fixas');
  await page.getByRole('link', { name: 'Mudar Salário de Motorista Fictício' }).click();
  await expect(page).toHaveURL(/colaboradores/);

  const reserve = page.getByRole('region', { name: 'Dinheiro reservado' });
  test.skip(day > 28, 'Nos dias 29 a 31, nada é reservado hoje.');
  await expect(reserve).toContainText('R$ 272,73');
  await page.goto('/painel');
  const available = page.getByRole('region', { name: 'Dinheiro disponível' });
  await expect(available).toContainText('R$ 500,00');
  await expect(available).toContainText('Hoje, pague o seu salário, de R$ 3.000,00.');
  await expect(available).toContainText('Você usou dinheiro que estava reservado.');
  await expectAccessible(page);

  await available.getByRole('link', { name: 'Ver salário e encargos' }).click();
  await reserve.getByRole('button', { name: 'Pagar 13º salário com a reserva' }).click();
  await page.getByLabel('Valor (R$)').fill('72,73');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Registrar pagamento' }).click();
  await expect(reserve).toContainText('R$ 200,00');
  await reserve.getByRole('button', { name: 'Liberar a reserva de Férias e um terço' }).click();
  await page.getByRole('button', { name: 'Liberar', exact: true }).click();
  await expect(reserve).not.toContainText('R$ 363,64');
  const paid = page.getByRole('row').filter({ hasText: 'Pago' });
  await expect(paid).toContainText(formatDate(today));
  await page.goto('/financeiro/fluxo');
  await expect(available).toContainText('R$ 427,27');
  await expectAccessible(page);
});
