import Link from 'next/link';
import type { ReactNode } from 'react';
import { Brand } from './brand';

export function AuthPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-6 py-12">
      <Link href="/" className="self-start">
        <Brand />
      </Link>
      <h1 className="text-3xl font-bold text-balance">{title}</h1>
      {children}
    </main>
  );
}
