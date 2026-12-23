import Link from 'next/link';
import type { ReactNode } from 'react';
import { Brand } from './brand';

interface AuthPageProps {
  title: string;
  /** Etapa do primeiro acesso, como "Passo 1 de 2". */
  step?: string;
  children: ReactNode;
}

export function AuthPage({ title, step, children }: AuthPageProps) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-6 py-12">
      <Link href="/" className="self-start">
        <Brand />
      </Link>
      <div>
        {step && <p className="font-medium text-primaria">{step}</p>}
        <h1 className="text-3xl font-bold text-balance">{title}</h1>
      </div>
      {children}
    </main>
  );
}
