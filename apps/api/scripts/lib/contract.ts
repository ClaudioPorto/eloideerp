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
    // `text[]` primeiro: o cliente do PostgreSQL não conhece o tipo `capability`.
    const { rows } = await client.query<{ id: string }>(
      'SELECT set_license($1::text[]::capability[], $2::date, NULL) AS id',
      [capabilities, request.until ?? null],
    );
    const contractId = rows[0]!.id;
    const { rows: contracts } = await client.query<{ valid_to: Date | null }>(
      'SELECT valid_to FROM contract WHERE tenant_id = $1 AND id = $2',
      [tenantId, contractId],
    );
    const validTo = contracts[0]!.valid_to;
    await client.query('COMMIT');
    return { tenantId, contractId, capabilities, validTo };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

export async function findUser(client: Client, email: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    'SELECT id FROM identity."user" WHERE email = lower($1)',
    [email.trim()],
  );
  if (!rows[0]) throw new Error('Não há conta com este e-mail.');
  return rows[0].id;
}

async function findTenant(client: Client, email: string): Promise<string> {
  const userId = await findUser(client, email);
  await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
  const { rows } = await client.query<{ id: string }>(
    `SELECT tenant_id AS id FROM membership WHERE user_id = $1 AND role = 'OWNER'`,
    [userId],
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
