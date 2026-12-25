import type { Client } from 'pg';

export interface OpenDeletionRequest {
  requestedAt: Date;
  name: string;
  email: string;
}

/** Pedidos de exclusão em aberto de todos os clientes, do mais antigo para o mais novo. */
export async function openDeletionRequests(client: Client): Promise<OpenDeletionRequest[]> {
  // Com `row_security` desligado, uma leitura que esconderia linhas falha em vez de vir incompleta.
  await client.query('SET row_security = off');
  const { rows } = await client.query<OpenDeletionRequest>(
    `SELECT d.requested_at AS "requestedAt", u.name, u.email
       FROM deletion_request d JOIN identity."user" u ON u.id = d.requested_by
      WHERE d.cancelled_at IS NULL
      ORDER BY d.requested_at`,
  );
  return rows;
}
