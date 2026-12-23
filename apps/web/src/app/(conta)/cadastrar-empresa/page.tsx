import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthPage } from '../../../components/auth-page';
import { getMe } from '../../../lib/session';
import { CompanyForm } from './company-form';

export const metadata: Metadata = { title: 'Cadastrar empresa' };

export default async function Page() {
  const me = await getMe();
  if (!me) redirect('/entrar');
  if (me.memberships.length > 0) redirect('/painel');

  return (
    <AuthPage title="Cadastre sua empresa" step="Passo 2 de 2">
      <p>
        O EloideERP atende MEI. Use os dados do seu cartão CNPJ. Por enquanto, cada conta tem uma
        única empresa.
      </p>
      <CompanyForm />
    </AuthPage>
  );
}
