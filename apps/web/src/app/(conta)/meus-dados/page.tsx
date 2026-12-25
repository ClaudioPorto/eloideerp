import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthPage } from '../../../components/auth-page';
import { DataRights } from '../../../components/data-rights';
import { linkClass } from '../../../components/ui';
import { getContract, getDeletionRequest, getMe } from '../../../lib/session';

export const metadata: Metadata = { title: 'Seus dados' };

/** Para quem não entra nas telas internas, por falta de contrato ou de empresa. */
export default async function MyDataPage() {
  const me = await getMe();
  if (!me) redirect('/entrar');
  const active = me.memberships.find(({ tenantId }) => tenantId === me.activeTenantId);
  const contract = active && (await getContract());
  if (contract?.capabilities.includes('COMPANY')) redirect('/conta/dados');
  const isOwner = active?.role === 'OWNER';
  return (
    <AuthPage title="Seus dados">
      <DataRights isOwner={isOwner} requestedAt={isOwner ? await getDeletionRequest() : null} />
      <Link
        href={active ? '/sem-contrato' : '/cadastrar-empresa'}
        className={`${linkClass} self-start py-2`}
      >
        Voltar
      </Link>
    </AuthPage>
  );
}
