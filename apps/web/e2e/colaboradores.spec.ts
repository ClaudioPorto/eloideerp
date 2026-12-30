import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { todayInBrazil } from '../src/lib/dates';
import { expectAccessible } from './accessible';
import { createAccount, post } from './account';

test('colaboradores: cadastra, marca e vê a agenda de cada um', async ({ page }) => {
  const { companyId } = await createAccount(page);
  const today = todayInBrazil();
  // Marcado antes de haver o cadastro, só com o nome escrito.
  await post(page, `companies/${companyId}/appointments`, {
    ...{ id: randomUUID(), title: 'Escova', assignee: 'Caio Fictício' },
    ...{ date: today, start: '09:00', end: '10:00' },
  });
  await page.goto('/colaboradores');
  await expect(page.getByText('Nenhum colaborador cadastrado ainda.')).toBeVisible();
  await page.getByRole('button', { name: 'Novo colaborador' }).click();
  await page.getByLabel('Nome').fill('Bia Fictícia');
  await page.getByLabel('Se é colaborador: o que faz').fill('Cabeleireira');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Salvar' }).click();
  const person = page.getByRole('main').getByRole('row').filter({ hasText: 'Bia Fictícia' });
  await expect(person).toContainText('Cabeleireira');
  await expectAccessible(page);

  // Na agenda dela, o horário novo já vem com ela.
  await person.getByRole('link', { name: 'Ver agenda de Bia Fictícia' }).click();
  await expect(page.getByRole('heading', { name: 'Agenda da semana, Bia Fictícia' })).toBeVisible();
  const week = page.getByRole('region', { name: 'Quadro da semana' });
  await expect(week.getByRole('button', { name: /Escova/ })).toBeHidden();
  const add = async (title: string, start: string) => {
    await page.getByRole('button', { name: 'Novo agendamento' }).click();
    await page.getByLabel('O que vai ser feito?').fill(title);
    await expect(page.getByLabel('Quem vai atender, se quiser')).toHaveValue(/.+/);
    await page.getByLabel('Começa às').fill(start);
    await page.getByLabel('Termina às').fill('16:00');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(week.getByRole('button', { name: new RegExp(title) })).toBeVisible();
  };
  await add('Coloração', '14:00');
  await expect(page.getByRole('region', { name: 'Lembretes' })).not.toContainText('já tem outro');
  await add('Corte', '15:00');
  await expect(page.getByRole('region', { name: 'Lembretes' })).toContainText(
    'Bia Fictícia já tem outro horário',
  );
  await expectAccessible(page);

  // O nome escrito vira cadastro, e o horário entra na agenda da pessoa.
  const views = page.getByRole('navigation', { name: 'De quem é a agenda?' });
  await views.getByRole('link', { name: 'Todos' }).click();
  await expect(week.getByRole('button', { name: /Escova.*Com Caio Fictício/ })).toBeVisible();
  await page.getByRole('button', { name: 'Editar Escova' }).click();
  await expect(page.getByText('Está escrito “Caio Fictício”')).toBeVisible();
  await page.getByRole('button', { name: 'Novo colaborador' }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo colaborador' });
  await expect(dialog.getByLabel('Nome')).toHaveValue('Caio Fictício');
  await dialog.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  await views.getByRole('link', { name: 'Dia por colaborador' }).click();
  const day = page.getByRole('region', { name: 'Quadro do dia' });
  const columnOf = (name: string) =>
    page.viewportSize()!.width < 1024
      ? day.getByRole('region', { name })
      : day.getByRole('list', { name });
  await expect(columnOf('Bia Fictícia').getByRole('button')).toHaveCount(2);
  await expect(columnOf('Caio Fictício').getByRole('button')).toHaveCount(1);
  await expectAccessible(page);

  // A mesma pessoa também é cliente, no mesmo cadastro.
  await page.goto('/colaboradores');
  await page.getByRole('button', { name: 'Editar Bia Fictícia' }).click();
  await page.getByRole('checkbox', { name: 'Cliente' }).check();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.goto('/financeiro/clientes');
  await expect(page.getByRole('main').getByRole('row').filter({ hasText: 'Bia' })).toBeVisible();

  // Arquivar não apaga o que já está marcado.
  await page.goto('/colaboradores');
  await page.getByRole('button', { name: 'Arquivar Caio Fictício' }).click();
  await page.getByRole('button', { name: 'Confirmar arquivamento' }).click();
  await expect(page.getByRole('button', { name: 'Reativar Caio Fictício' })).toBeVisible();
  await page.goto(`/agenda?dia=${today}`);
  await expect(columnOf('Caio Fictício').getByRole('button')).toHaveCount(1);
  await expect(views.getByRole('link', { name: 'Caio Fictício' })).toBeHidden();
});
