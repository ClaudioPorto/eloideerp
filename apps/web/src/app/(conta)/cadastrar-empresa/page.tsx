import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthPage } from '../../../components/auth-page';
import { linkClass } from '../../../components/ui';
import { getMe } from '../../../lib/session';
import { CompanyForm } from './company-form';

export const metadata: Metadata = { title: 'Cadastrar empresa' };

export default async function Page() {
  const me = await getMe();
  if (!me) redirect('/entrar');
  if (me.memberships.length > 0) redirect('/painel');

  return (
    <AuthPage title="Cadastre sua empresa" step="Passo 2 de 3">
      <p>
        O EloideERP atende MEI. Por enquanto, cada conta tem uma única empresa. Depois desta tela,
        um guia pede, etapa por etapa, o que falta para começar a usar.
      </p>
      <CompanyForm />
      <Link href="/meus-dados" className={`${linkClass} self-start py-2`}>
        Baixar meus dados
      </Link>
    </AuthPage>
  );
}
