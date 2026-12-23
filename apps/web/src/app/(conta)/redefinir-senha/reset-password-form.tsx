'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Form, text } from '../../../components/form';
import { NewPasswordField } from '../../../components/password-field';
import { linkClass } from '../../../components/ui';
import { resetPassword } from '../../../lib/auth-client';

export function ResetPasswordForm({ token }: { token: string }) {
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <p role="status">
        Senha alterada. Por segurança, encerramos o acesso nos outros aparelhos.{' '}
        <Link href="/entrar" className={linkClass}>
          Entrar
        </Link>
      </p>
    );
  }

  return (
    <>
      <Form
        submitLabel="Salvar nova senha"
        onSuccess={() => setDone(true)}
        submit={(data) => resetPassword({ token, newPassword: text(data, 'password') })}
      >
        <NewPasswordField label="Nova senha" />
      </Form>
      <p>
        O link não funciona?{' '}
        <Link href="/esqueci-senha" className={linkClass}>
          Pedir outro
        </Link>
      </p>
    </>
  );
}
