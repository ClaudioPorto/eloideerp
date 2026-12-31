import type { Metadata } from 'next';
import { AuthPage } from '../../../components/auth-page';
import { SignUpForm } from './sign-up-form';

export const metadata: Metadata = { title: 'Criar conta' };

export default function Page() {
  return (
    <AuthPage title="Criar conta" step="Passo 1 de 2">
      <SignUpForm />
    </AuthPage>
  );
}
