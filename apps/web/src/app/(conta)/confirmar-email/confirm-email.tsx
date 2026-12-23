'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Form } from '../../../components/form';
import { linkClass } from '../../../components/ui';
import { verifyEmail } from '../../../lib/auth-client';

/** A confirmação exige um clique: leitores automáticos de e-mail abrem links sozinhos. */
export function ConfirmEmail({ token }: { token: string }) {
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <p role="status">
        E-mail confirmado.{' '}
        <Link href="/entrar" className={linkClass}>
          Entrar
        </Link>
      </p>
    );
  }

  return (
    <>
      <p>Confirme que este e-mail é seu para liberar o acesso à conta.</p>
      <Form
        submitLabel="Confirmar e-mail"
        onSuccess={() => setDone(true)}
        submit={() => verifyEmail(token)}
      >
        {null}
      </Form>
      <p>
        O link venceu?{' '}
        <Link href="/entrar" className={linkClass}>
          Entre
        </Link>{' '}
        com seu e-mail e senha para receber outro.
      </p>
    </>
  );
}
