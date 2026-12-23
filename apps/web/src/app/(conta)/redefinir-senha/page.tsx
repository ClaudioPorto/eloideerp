import type { Metadata } from 'next';
import { AuthPage } from '../../../components/auth-page';
import { ResetPasswordForm } from './reset-password-form';

export const metadata: Metadata = { title: 'Criar nova senha' };

export default async function Page({ searchParams }: PageProps<'/redefinir-senha'>) {
  const { token } = await searchParams;
  return (
    <AuthPage title="Criar nova senha">
      <ResetPasswordForm token={typeof token === 'string' ? token : ''} />
    </AuthPage>
  );
}
