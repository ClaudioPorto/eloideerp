'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Field, Form, text } from '../../../components/form';
import { linkClass } from '../../../components/ui';
import { signIn } from '../../../lib/auth-client';

export function SignInForm() {
  const router = useRouter();
  return (
    <>
      <Form
        submitLabel="Entrar"
        onSuccess={() => router.replace('/painel')}
        submit={(data) => signIn({ email: text(data, 'email'), password: text(data, 'password') })}
      >
        <Field label="E-mail" name="email" type="email" autoComplete="email" />
        <Field label="Senha" name="password" type="password" autoComplete="current-password" />
      </Form>
      <p>
        <Link href="/esqueci-senha" className={linkClass}>
          Esqueci minha senha
        </Link>
      </p>
      <p>
        Ainda não tem conta?{' '}
        <Link href="/cadastro" className={linkClass}>
          Criar conta
        </Link>
      </p>
    </>
  );
}
