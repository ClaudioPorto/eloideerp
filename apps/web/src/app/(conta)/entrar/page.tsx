import type { Metadata } from 'next';
import { AuthPage } from '../../../components/auth-page';
import { SignInForm } from './sign-in-form';

export const metadata: Metadata = { title: 'Entrar' };

export default function Page() {
  return (
    <AuthPage title="Entrar">
      <SignInForm />
    </AuthPage>
  );
}
