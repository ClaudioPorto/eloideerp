import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { getMe } from './session';

/**
 * Quem administra o EloideERP. Para os outros, a página não existe. Toda página da administração
 * chama esta função, porque o layout não é refeito a cada navegação. Quem autoriza é a API.
 */
export const requireAdmin = cache(async () => {
  const me = await getMe();
  if (!me) redirect('/entrar');
  if (!me.isPlatformAdmin) notFound();
  return me;
});
