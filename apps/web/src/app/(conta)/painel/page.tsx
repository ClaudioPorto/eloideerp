import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Brand } from '../../../components/brand';
import { getMe } from '../../../lib/session';
import { SignOutButtons } from './sign-out-buttons';

export const metadata: Metadata = { title: 'Painel' };

export default async function PanelPage() {
  const me = await getMe();
  if (!me) redirect('/entrar');

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-6 px-6 py-12">
      <Brand />
      <h1 className="text-3xl font-bold wrap-anywhere">Olá, {me.name}</h1>
      <p className="wrap-anywhere">Você entrou como {me.email}.</p>
      <p>Sua conta está pronta. O cadastro da empresa está em desenvolvimento.</p>
      <SignOutButtons />
    </main>
  );
}
