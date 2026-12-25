import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthPage } from '../../../components/auth-page';
import { SignOutButtons } from '../../../components/sign-out-buttons';
import { linkClass } from '../../../components/ui';
import { getContract, getMe } from '../../../lib/session';

export const metadata: Metadata = { title: 'Sem contrato ativo' };

export default async function NoContractPage() {
  const me = await getMe();
  if (!me) redirect('/entrar');
  if (me.memberships.length === 0) redirect('/cadastrar-empresa');
  const contract = await getContract();
  if (contract?.capabilities.includes('COMPANY')) redirect('/painel');
  return (
    <AuthPage title="Sua conta está sem contrato ativo">
      <p>
        Por isso, as telas da empresa não abrem. Nada foi apagado: com um contrato novo, tudo volta
        como estava.
      </p>
      <Link href="/meus-dados" className={`${linkClass} self-start py-2`}>
        Baixar ou excluir meus dados
      </Link>
      <SignOutButtons />
    </AuthPage>
  );
}
