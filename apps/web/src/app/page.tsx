import Link from 'next/link';
import { Brand } from '../components/brand';
import { primaryButtonClass, secondaryButtonClass } from '../components/ui';
import { ACCOUNTS_AVAILABLE } from '../lib/api-url';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 px-6 py-12">
      <Brand />
      <h1 className="text-4xl font-bold text-balance sm:text-5xl">
        Mais organização para quem faz acontecer.
      </h1>
      <span aria-hidden="true" className="h-1 w-24 rounded-full bg-destaque" />
      <p className="text-lg">O sistema de gestão para MEI está em desenvolvimento.</p>
      {ACCOUNTS_AVAILABLE && (
        <div className="flex flex-wrap gap-3">
          <Link href="/cadastro" className={primaryButtonClass}>
            Criar conta
          </Link>
          <Link href="/entrar" className={secondaryButtonClass}>
            Entrar
          </Link>
        </div>
      )}
    </main>
  );
}
