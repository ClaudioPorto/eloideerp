'use client';

import { Fingerprint } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Field, Form, text } from '../../../components/form';
import { linkClass, primaryButtonClass } from '../../../components/ui';
import { signIn } from '../../../lib/auth-client';
import { remember, useRemembered } from '../../../lib/device-memory';
import { signInWithBiometrics } from '../../../lib/passkey-client';

export function SignInForm() {
  const router = useRouter();
  const email = useRemembered('email') ?? '';
  const enter = () => router.replace('/painel');
  return (
    <>
      <BiometricsSignIn onSuccess={enter} />
      <Form
        submitLabel="Entrar"
        onSuccess={enter}
        submit={async (data) => {
          const typed = text(data, 'email').trim();
          const rememberMe = data.has('remember');
          const result = await signIn({
            email: typed,
            password: text(data, 'password'),
            rememberMe,
          });
          if (result.ok) remember('email', rememberMe ? typed.toLowerCase() : null);
          return result;
        }}
      >
        {/* A chave remonta o campo quando o e-mail lembrado é lido, depois da página do servidor. */}
        <Field
          key={email}
          label="E-mail"
          name="email"
          type="email"
          autoComplete="username"
          defaultValue={email}
        />
        <Field label="Senha" name="password" type="password" autoComplete="current-password" />
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="remember"
            defaultChecked
            className="mt-0.5 size-6 shrink-0 accent-acao"
          />
          <span>
            <span className="block font-medium">Lembrar de mim neste aparelho</span>
            <span className="text-sm">Desmarque se outras pessoas usam este aparelho.</span>
          </span>
        </label>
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

/** Só aparece no aparelho em que a biometria foi ativada. */
function BiometricsSignIn({ onSuccess }: { onSuccess: () => void }) {
  const active = useRemembered('biometria') === 'ativa';
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function enter() {
    setPending(true);
    setError(undefined);
    const result = await signInWithBiometrics();
    setPending(false);
    if (result.ok) onSuccess();
    else setError(result.message);
  }

  return (
    <div className="flex flex-col gap-3 empty:hidden">
      {active && (
        <button
          type="button"
          disabled={pending}
          onClick={enter}
          className={`${primaryButtonClass} min-h-14`}
        >
          <Fingerprint aria-hidden="true" className="size-6" />
          {pending ? 'Aguarde…' : 'Usar digital, rosto ou PIN'}
        </button>
      )}
      {error && (
        <p role="alert" className="font-medium text-acao">
          {error}
        </p>
      )}
      {active && <p className="text-center text-sm">ou entre com a senha</p>}
    </div>
  );
}
