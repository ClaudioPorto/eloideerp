import { randomInt, randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { mailLink } from './mail';

export const PASSWORD = 'primeira-senha-1';

/** Chama a API como a tela, com a sessão do navegador do teste. */
export async function post(page: Page, path: string, data: object): Promise<unknown> {
  const headers = { Origin: 'http://localhost:3000' };
  const response = await page.request.post(`/api/v1/${path}`, { data, headers });
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

/** Cria a conta pela API e entra, ainda sem empresa. */
export async function createUser(page: Page) {
  // Um IP próprio não disputa o limite de tentativas com os outros testes.
  const ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  await page.context().setExtraHTTPHeaders({ 'X-Forwarded-For': ip });
  const email = `e2e-${randomUUID()}@example.com`;
  await post(page, 'auth/sign-up/email', { name: 'Pessoa de Teste', email, password: PASSWORD });
  const token = new URL(await mailLink(page.request, email, '/confirmar-email')).searchParams;
  await page.request.get(`/api/v1/auth/verify-email?${token}`);
  await post(page, 'auth/sign-in/email', { email, password: PASSWORD });
  return { email };
}

/** Cria a conta e a empresa pela API e deixa a pessoa dentro do sistema. */
export async function createAccount(page: Page) {
  const { email } = await createUser(page);
  const [company] = (await post(page, 'companies', {
    cnpj: '12ABC34501DE35',
    legalName: 'Empresa Fictícia',
    meiSince: '2024-03-15',
  })) as { id: string }[];
  return { email, companyId: company!.id };
}
