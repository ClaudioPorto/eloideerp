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

export type AccountKind = 'CASH' | 'CHECKING' | 'SAVINGS' | 'OTHER';

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  openingBalance: string;
  openingDate: string;
  archived: boolean;
}

export type CategoryKind = 'INCOME' | 'EXPENSE';

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  archived: boolean;
}

export interface Entry {
  id: string;
  kind: CategoryKind;
  amount: string;
  description: string;
  competenceDate: string;
  paymentDate: string;
  account: { id: string; name: string };
  category: { id: string; name: string };
  reversal: { reason: string; createdAt: string } | null;
}

export interface EntriesMonth {
  income: string;
  expense: string;
  entries: Entry[];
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

/** Contas financeiras, com as arquivadas. Só para componentes de servidor. */
export const getAccounts = async (companyId: string) =>
  (await read<Account[]>(`companies/${companyId}/financial-accounts`)) ?? [];

/** Categorias de receita e despesa, com as arquivadas. Só para componentes de servidor. */
export const getCategories = async (companyId: string) =>
  (await read<Category[]>(`companies/${companyId}/financial-categories`)) ?? [];

/** Lançamentos do mês (AAAA-MM), ou `null` sem sessão. Só para componentes de servidor. */
export const getEntries = (companyId: string, month: string) =>
  read<EntriesMonth>(`companies/${companyId}/financial-entries?month=${month}`);
