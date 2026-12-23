import type { Metadata } from 'next';
import { requireWorkspace } from '../../../../lib/workspace';
import { SignOutButtons } from './sign-out-buttons';

export const metadata: Metadata = { title: 'Conta' };

export default async function AccountPage() {
  const { me } = await requireWorkspace();
  return (
    <>
      <h1 className="text-3xl font-bold">Conta</h1>
      <p className="wrap-anywhere">
        Você entrou como {me.name} ({me.email}).
      </p>
      <SignOutButtons />
    </>
  );
}
