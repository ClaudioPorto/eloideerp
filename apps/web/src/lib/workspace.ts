import { redirect } from 'next/navigation';
import { cache } from 'react';
import { getCompanies, getMe } from './session';

/**
 * Usuário e empresas das telas internas. Leva à etapa que falta quem não entrou ou não cadastrou
 * a empresa. Toda página interna chama esta função, porque o layout não é refeito a cada navegação.
 */
export const requireWorkspace = cache(async () => {
  const me = await getMe();
  if (!me) redirect('/entrar');
  if (me.memberships.length === 0) redirect('/cadastrar-empresa');
  return { me, companies: await getCompanies() };
});
