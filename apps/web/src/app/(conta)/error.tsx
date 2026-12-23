'use client';

import Link from 'next/link';
import { linkClass } from '../../components/ui';

export default function AccountError() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 px-6 py-12">
      <h1 className="text-3xl font-bold">Não foi possível abrir esta página</h1>
      <p>O servidor não respondeu. Tente de novo em instantes.</p>
      <Link href="/" className={linkClass}>
        Voltar ao início
      </Link>
    </main>
  );
}
