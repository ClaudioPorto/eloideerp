'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Field, Form, text } from '../../../components/form';
import { NewPasswordField } from '../../../components/password-field';
import { linkClass } from '../../../components/ui';
import { signUp } from '../../../lib/auth-client';

export function SignUpForm() {
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <div role="status" className="flex flex-col gap-4">
        <p>Enviamos um e-mail com o próximo passo. Abra o link para continuar.</p>
        <p>
          Não chegou? Verifique o spam ou tente{' '}
          <Link href="/entrar" className={linkClass}>
            entrar
          </Link>
          : enviaremos outro link.
        </p>
      </div>
    );
  }

  return (
    <>
      <Form
        submitLabel="Criar conta"
        onSuccess={() => setDone(true)}
        submit={(data) =>
          signUp({
            name: text(data, 'name'),
            email: text(data, 'email'),
            password: text(data, 'password'),
          })
        }
      >
        <Field label="Nome" name="name" autoComplete="name" maxLength={120} />
        <Field label="E-mail" name="email" type="email" autoComplete="email" />
        <NewPasswordField label="Senha" />
      </Form>
      <p>
        Já tem conta?{' '}
        <Link href="/entrar" className={linkClass}>
          Entrar
        </Link>
      </p>
    </>
  );
}
