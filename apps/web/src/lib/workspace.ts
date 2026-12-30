import { redirect } from 'next/navigation';
import { cache } from 'react';
import { enabledFeatures } from './features';
import { getCompanies, getContract, getMe } from './session';

/**
 * Usuário, empresas e recursos das telas internas. Leva à etapa que falta quem não entrou, não
 * cadastrou a empresa ou ficou sem contrato. Toda página interna chama esta função, porque o
 * layout não é refeito a cada navegação.
 */
export const requireWorkspace = cache(async () => {
  const me = await getMe();
  if (!me) redirect('/entrar');
  if (me.memberships.length === 0) redirect('/cadastrar-empresa');
  const contract = await getContract();
  if (!contract) redirect('/entrar');
  if (!contract.capabilities.includes('COMPANY')) redirect('/sem-contrato');
  const active = me.memberships.find(({ tenantId }) => tenantId === me.activeTenantId);
  const companies = await getCompanies();
  // Só decide o que mostrar. Quem autoriza é a API.
  return {
    me,
    isOwner: active?.role === 'OWNER',
    ...contract,
    companies,
    features: enabledFeatures(companies),
  };
});
