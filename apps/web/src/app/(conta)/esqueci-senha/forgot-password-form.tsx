'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Field, Form, text } from '../../../components/form';
import { linkClass } from '../../../components/ui';
import { requestPasswordReset } from '../../../lib/auth-client';

export function ForgotPasswordForm() {
  const [done, setDone] = useState(false);

  return (
    <>
      {done ? (
        <p role="status">
          Se houver uma conta com este e-mail, você receberá um link para criar uma nova senha. Ele
          vale por 1 hora.
        </p>
      ) : (
        <Form
          submitLabel="Enviar link"
          onSuccess={() => setDone(true)}
          submit={(data) => requestPasswordReset({ email: text(data, 'email') })}
        >
          <Field label="E-mail da conta" name="email" type="email" autoComplete="email" />
        </Form>
      )}
      <p>
        <Link href="/entrar" className={linkClass}>
          Voltar para a entrada
        </Link>
      </p>
    </>
  );
}
