import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { addDays, formatDate, todayInBrazil } from '../src/lib/dates';
import { expectAccessible } from './accessible';
import { createAccount, post } from './account';

test('agenda: marca, confirma, remarca e cancela', async ({ page }) => {
  const { companyId } = await createAccount(page);
  await post(page, `companies/${companyId}/contacts`, {
    name: 'Ana Fictícia',
    phone: '51991234567',
  });
  const today = todayInBrazil();
  const isPhone = page.viewportSize()!.width < 1024;
  await page.goto('/painel');
  await page
    .getByRole(isPhone ? 'banner' : 'navigation')
    .getByRole('link', { name: 'Agenda', exact: true })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Agenda e atendimento');
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Novo agendamento' }).click();
  await page.getByLabel('O que vai ser feito?').fill('Visita técnica');
  await page.getByLabel('Cliente, se quiser').selectOption('Ana Fictícia');
  await expect(page.getByLabel('Dia', { exact: true })).toHaveValue(today);
  // O término acompanha o começo.
  await page.getByLabel('Começa às').fill('14:00');
  await expect(page.getByLabel('Termina às')).toHaveValue('15:00');
  await page.getByLabel('Local, se quiser').fill('Rua Fictícia, 10');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();

  const week = page.getByRole('region', { name: 'Quadro da semana' });
  const weeks = page.getByRole('navigation', { name: 'Semanas' });
  const block = week.getByRole('button', { name: /Ana Fictícia/ });
  await expect(block).toContainText('Falta confirmar');
  await expect(page.getByRole('region', { name: 'Lembretes' })).toContainText('Confirmar');
  await expectAccessible(page);

  await block.click();
  const dialog = page.getByRole('dialog', { name: 'Visita técnica' });
  await expect(dialog).toContainText('das 14:00 às 15:00');
  await expect(dialog.getByRole('link', { name: 'Pedir confirmação no WhatsApp' })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/5551991234567\?text=/,
  );
  await expectAccessible(page);
  await dialog.getByText('Confirmado', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Salvar situação' }).click();
  await expect(block).toContainText('Confirmado');
  await expect(page.getByRole('region', { name: 'Lembretes' })).toContainText('Tudo em dia.');

  const row = page.getByRole('main').getByRole('row').filter({ hasText: 'Visita técnica' });
  await row.getByRole('button', { name: 'Editar Visita técnica' }).click();
  await page.getByLabel('Termina às').fill('13:00');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'precisa ser depois do início' }),
  ).toBeVisible();
  await page.getByLabel('Termina às').fill('16:30');
  await page.getByLabel('Dia', { exact: true }).fill(addDays(today, 7));
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(block).toBeHidden();
  await weeks.getByRole('link', { name: 'Próxima semana' }).click();
  await expect(block).toBeVisible();

  await row.getByRole('button', { name: 'Cancelar Visita técnica' }).click();
  await page.getByRole('button', { name: 'Confirmar cancelamento' }).click();
  await expect(block).toContainText('Cancelado');
  await expectAccessible(page);
  await weeks.getByRole('link', { name: 'Hoje' }).click();
  await expect(page).toHaveURL('/agenda');
});

test('contratos: cadastra, avisa, renova e encerra', async ({ page }) => {
  const { companyId } = await createAccount(page);
  const today = todayInBrazil();
  await page.goto('/contratos');
  await expect(page.getByText('Nenhum contrato ainda.')).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Novo contrato' }).click();
  const form = page.getByRole('dialog', { name: 'Novo contrato' });
  await form.getByRole('button', { name: 'Novo cliente' }).click();
  const customer = page.getByRole('dialog', { name: 'Novo cliente' });
  await customer.getByLabel('Nome').fill('Ana Fictícia');
  await customer.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(customer).toBeHidden();
  await form.getByLabel('O que foi combinado?').fill('Manutenção mensal');
  await form.getByLabel('Termina em, se tiver prazo').fill(addDays(today, 10));
  await form.getByLabel('Valor em reais, se tiver').fill('250,00');
  await form.getByLabel('Esse valor é').selectOption('Por mês');
  await expectAccessible(page);
  await form.getByRole('button', { name: 'Salvar' }).click();

  const row = page.getByRole('main').getByRole('row').filter({ hasText: 'CT-0001' });
  await expect(row).toContainText('A vencer');
  await expect(row).toContainText('R$ 250,00');
  await expect(page.getByRole('region', { name: 'Próximas renovações' })).toContainText(
    'Em 10 dias',
  );
  await expectAccessible(page);

  await page.goto('/avisos');
  await page
    .getByRole('region', { name: 'Contratos para renovar' })
    .getByRole('link', { name: /Renovar ou encerrar/ })
    .click();
  await expect(page).toHaveURL('/contratos?busca=CT-0001');
  await row.getByRole('button', { name: 'Renovar CT-0001' }).click();
  await page.getByLabel('Passa a valer até').fill(addDays(today, 400));
  await page.getByLabel('Valor por mês em reais').fill('280');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Renovar', exact: true }).click();
  await expect(row).toContainText(formatDate(addDays(today, 400)));
  await expect(row).toContainText('R$ 280,00');
  await expect(row).toContainText('Ativo');

  await row.getByRole('button', { name: 'Encerrar CT-0001' }).click();
  await page.getByRole('button', { name: 'Confirmar encerramento' }).click();
  await expect(row).toContainText('Encerrado');
  await expect(row.getByRole('button', { name: 'Reabrir CT-0001' })).toBeVisible();

  // Só garantia: o fim dela é o único prazo.
  const [contact] = (await (
    await page.request.get(`/api/v1/companies/${companyId}/contacts`)
  ).json()) as { id: string }[];
  await post(page, `companies/${companyId}/agreements`, {
    ...{ id: randomUUID(), party: 'CUSTOMER', contactId: contact!.id, kind: 'WARRANTY' },
    ...{ description: 'Geladeira vendida', startDate: today, warrantyUntil: addDays(today, 90) },
  });
  await page.goto('/busca?q=geladeira');
  await page
    .getByRole('region', { name: 'Contratos e garantias' })
    .getByRole('link', { name: /CT-0002/ })
    .click();
  await expect(page.getByRole('region', { name: 'Garantias em vigor por tipo' })).toContainText(
    'Só garantia1 garantia100%',
  );
  await page.getByRole('button', { name: 'Editar CT-0002' }).click();
  await expect(page.getByLabel('Garantia até')).toHaveAttribute('required');
  await expect(page.getByLabel('Termina em, se tiver prazo')).toBeHidden();
  await expectAccessible(page);
});
