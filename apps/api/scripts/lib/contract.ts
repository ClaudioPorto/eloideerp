import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';

/** Nomes usados no comando. O cadastro da empresa entra em todo contrato: sem ele, nada abre. */
export const RESOURCES: Record<string, string> = { financeiro: 'FINANCIAL', fiscal: 'FISCAL' };
const ALWAYS = 'COMPANY';

export interface ContractRequest {
  /** E-mail de quem cadastrou a empresa. */
  email: string;
  resources: string[];
  /** Último dia do contrato (AAAA-MM-DD), inteiro, no horário de Brasília. */
  until?: string | undefined;
}

/**
 * Encerra o contrato atual, ou o direito inicial, e começa outro agora, na mesma transação.
 * Nada é apagado: os contratos anteriores ficam como histórico.
 */
export async function setContract(client: Client, request: ContractRequest) {
  const unknown = request.resources.filter((name) => !Object.hasOwn(RESOURCES, name));
  if (unknown.length) {
    throw new Error(
      `Recurso desconhecido: ${unknown.join(', ')}. Use ${Object.keys(RESOURCES).join(' ou ')}.`,
    );
  }
  if (request.until !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(request.until)) {
    throw new Error('O último dia precisa estar no formato AAAA-MM-DD.');
  }
  const capabilities = [...new Set([ALWAYS, ...request.resources.map((name) => RESOURCES[name]!)])];

  await client.query('BEGIN');
  try {
    const tenantId = await findTenant(client, request.email);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    // Um comando por vez para o mesmo cliente.
    await client.query('SELECT 1 FROM tenant WHERE id = $1 FOR UPDATE', [tenantId]);

    // `now()` é o mesmo em toda a transação: um contrato acaba no instante em que o outro começa.
    const { rows } = await client.query<{ valid_to: Date | null; past: boolean }>(
      `SELECT valid_to, coalesce(valid_to <= now(), false) AS past
         FROM (SELECT ($1::date + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo' AS valid_to) t`,
      [request.until ?? null],
    );
    const { valid_to: validTo, past } = rows[0]!;
    if (past) throw new Error('O último dia do contrato já passou.');

    await client.query(
      `UPDATE contract SET ended_at = now()
        WHERE tenant_id = $1 AND ended_at IS NULL AND (valid_to IS NULL OR valid_to > now())`,
      [tenantId],
    );
    await client.query(
      `UPDATE tenant_entitlement SET valid_to = now()
        WHERE tenant_id = $1 AND (valid_to IS NULL OR valid_to > now())`,
      [tenantId],
    );
    const contractId = randomUUID();
    await client.query(
      'INSERT INTO contract (tenant_id, id, valid_from, valid_to) VALUES ($1, $2, now(), $3)',
      [tenantId, contractId, validTo],
    );
    await client.query(
      `INSERT INTO tenant_entitlement (tenant_id, id, capability, valid_from, valid_to, contract_id)
       SELECT $1, gen_random_uuid(), c::capability, now(), $2, $3 FROM unnest($4::text[]) AS c`,
      [tenantId, validTo, contractId, capabilities],
    );
    await client.query(
      `INSERT INTO tenant_capability (tenant_id, capability)
       SELECT $1, c::capability FROM unnest($2::text[]) AS c ON CONFLICT DO NOTHING`,
      [tenantId, capabilities],
    );
    await client.query('COMMIT');
    return { tenantId, contractId, capabilities, validTo };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function findTenant(client: Client, email: string): Promise<string> {
  const { rows: users } = await client.query<{ id: string }>(
    'SELECT id FROM identity."user" WHERE email = lower($1)',
    [email.trim()],
  );
  const user = users[0];
  if (!user) throw new Error('Não há conta com este e-mail.');
  await client.query("SELECT set_config('app.user_id', $1, true)", [user.id]);
  const { rows } = await client.query<{ id: string }>(
    `SELECT tenant_id AS id FROM membership WHERE user_id = $1 AND role = 'OWNER'`,
    [user.id],
  );
  if (rows.length !== 1) {
    throw new Error(
      rows.length
        ? 'Esta conta é dona de mais de um cadastro. O comando ainda não trata esse caso.'
        : 'Esta conta ainda não cadastrou uma empresa.',
    );
  }
  return rows[0]!.id;
}
