import type { Metadata } from 'next';
import { AuthPage } from '../../../components/auth-page';
import { ConfirmEmail } from './confirm-email';

export const metadata: Metadata = { title: 'Confirmar e-mail' };

export default async function Page({ searchParams }: PageProps<'/confirmar-email'>) {
  const { token } = await searchParams;
  return (
    <AuthPage title="Confirmar e-mail">
      <ConfirmEmail token={typeof token === 'string' ? token : ''} />
    </AuthPage>
  );
}
