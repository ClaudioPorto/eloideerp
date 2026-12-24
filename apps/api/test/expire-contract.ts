import { Client } from 'pg';
import { loadLocalEnv } from '../src/shared/config/load-env.ts';

/** Só para os testes de tela: `node test/expire-contract.ts <e-mail>` faz o prazo acabar agora. */
loadLocalEnv();
const client = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
await client.connect();
try {
  await client.query('BEGIN');
  const { rows } = await client.query<{ id: string }>(
    'SELECT id FROM identity."user" WHERE email = $1',
    [process.argv[2]],
  );
  await client.query("SELECT set_config('app.user_id', $1, true)", [rows[0]!.id]);
  await client.query(
    "SELECT set_config('app.tenant_id', (SELECT tenant_id::text FROM membership), true)",
  );
  await client.query('UPDATE contract SET valid_to = now() WHERE ended_at IS NULL');
  await client.query('UPDATE tenant_entitlement SET valid_to = now() WHERE valid_to > now()');
  await client.query('COMMIT');
} finally {
  await client.end();
}
