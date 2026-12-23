import { headers } from 'next/headers';
import { API_URL } from './api-url';

export interface Me {
  name: string;
  email: string;
  memberships: { tenantId: string; role: 'OWNER' | 'MEMBER' }[];
  activeTenantId: string | null;
}

export type Framework = 'MEI' | 'ME' | 'EPP' | 'NONE';

export interface Company {
  id: string;
  legalName: string;
  establishments: { id: string; cnpj: string; tradeName: string | null }[];
}

export interface Profile {
  validFrom: string;
  validTo: string | null;
  legalNature: { code: string; name: string };
  framework: Framework;
  taxRegime: 'SIMPLES_NACIONAL' | 'LUCRO_PRESUMIDO' | 'LUCRO_REAL';
  taxMethod: 'SIMEI' | null;
}

/** Lê a API com o cookie do usuário. Devolve `null` se não houver sessão. */
async function read<T>(path: string): Promise<T | null> {
  const cookie = (await headers()).get('cookie');
  if (!cookie) return null;
  const response = await fetch(`${API_URL}/v1/${path}`, { headers: { cookie }, cache: 'no-store' });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`A API respondeu ${response.status}`);
  return (await response.json()) as T;
}

/** Usuário da sessão atual, ou `null` se não houver. Só para componentes de servidor. */
export const getMe = () => read<Me>('me');

/** Empresas do tenant ativo. Só para componentes de servidor. */
export const getCompanies = async () => (await read<Company[]>('companies')) ?? [];

/** Perfis da empresa, do mais recente para o mais antigo. Só para componentes de servidor. */
export const getProfiles = async (companyId: string) =>
  (await read<Profile[]>(`companies/${companyId}/profiles`)) ?? [];
