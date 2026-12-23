import { headers } from 'next/headers';
import { API_URL } from './api-url';

export interface Me {
  name: string;
  email: string;
  memberships: { tenantId: string; role: 'OWNER' | 'MEMBER' }[];
  activeTenantId: string | null;
}

/** Usuário da sessão atual, ou `null` se não houver. Só para componentes de servidor. */
export async function getMe(): Promise<Me | null> {
  const cookie = (await headers()).get('cookie');
  if (!cookie) return null;
  const response = await fetch(`${API_URL}/v1/me`, { headers: { cookie }, cache: 'no-store' });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`A API respondeu ${response.status}`);
  return (await response.json()) as Me;
}
