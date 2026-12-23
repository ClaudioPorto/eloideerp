import type { Metadata } from 'next';
import { AuthPage } from '../../../components/auth-page';
import { ForgotPasswordForm } from './forgot-password-form';

export const metadata: Metadata = { title: 'Recuperar senha' };

export default function Page() {
  return (
    <AuthPage title="Recuperar senha">
      <ForgotPasswordForm />
    </AuthPage>
  );
}
