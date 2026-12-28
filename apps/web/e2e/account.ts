import { randomInt, randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { mailLink } from './mail';

export const PASSWORD = 'primeira-senha-1';

/** Cria a conta e a empresa pela API, sem passar pelas telas, e já deixa a pessoa dentro. */
export async function createCompany(page: Page) {
  // Um IP próprio não disputa o limite de tentativas com os outros testes.
  const ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  await page.context().setExtraHTTPHeaders({ 'X-Forwarded-For': ip });
  const email = `e2e-${randomUUID()}@example.com`;
  const post = async (path: string, data: object) => {
    const headers = { Origin: 'http://localhost:3000' };
    const response = await page.request.post(`/api/v1/${path}`, { data, headers });
    expect(response.ok()).toBe(true);
    return (await response.json()) as { id: string }[];
  };
  await post('auth/sign-up/email', { name: 'Pessoa de Teste', email, password: PASSWORD });
  const token = new URL(await mailLink(page.request, email, '/confirmar-email')).searchParams;
  await page.request.get(`/api/v1/auth/verify-email?${token}`);
  await post('auth/sign-in/email', { email, password: PASSWORD });
  const [company] = await post('companies', {
    cnpj: '12ABC34501DE35',
    legalName: 'Empresa Fictícia',
    meiSince: '2024-03-15',
  });
  return { email, companyId: company!.id, post };
}
