import { type APIRequestContext, expect } from '@playwright/test';

const MAILPIT = 'http://localhost:8025/api/v1';

/** Lê na caixa de teste o link que aponta para `path`. */
export async function mailLink(
  request: APIRequestContext,
  email: string,
  path: string,
): Promise<string> {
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
