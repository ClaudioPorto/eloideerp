import type { Client } from 'pg';
import { findUser } from './contract.ts';

/** Dá ou tira de uma conta a administração do EloideERP. Repetir não muda nada. */
export async function setPlatformAdmin(
  client: Client,
  email: string,
  isAdmin: boolean,
): Promise<void> {
  const userId = await findUser(client, email);
  await client.query(
    isAdmin
      ? 'INSERT INTO operation.platform_admin (user_id) VALUES ($1) ON CONFLICT DO NOTHING'
      : 'DELETE FROM operation.platform_admin WHERE user_id = $1',
    [userId],
  );
}
