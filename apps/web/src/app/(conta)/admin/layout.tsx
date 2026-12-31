import Link from 'next/link';
import type { ReactNode } from 'react';
import { Brand } from '../../../components/brand';
import { requireAdmin } from '../../../lib/admin';
import { AdminNav } from './admin-nav';

/** Separada das telas da empresa: aqui se cuida dos clientes do EloideERP. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  return (
    <>
      <a
        href="#conteudo"
        className="sr-only rounded-lg bg-acao px-4 py-3 font-semibold text-white focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-30"
      >
        Ir para o conteúdo
      </a>
      <header className="bg-painel text-white">
        <div className="mx-auto flex max-w-[100rem] flex-wrap items-center gap-x-8 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
          <Link href="/admin" className="outline-offset-4 focus-visible:outline-white">
            <Brand negative />
          </Link>
          <AdminNav />
          <Link
            href="/painel"
            className="flex min-h-11 items-center font-medium underline underline-offset-4 focus-visible:outline-white sm:ml-auto"
          >
            Voltar à minha empresa
          </Link>
        </div>
      </header>
      <main
        id="conteudo"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-[100rem] flex-col gap-6 px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8"
      >
        {children}
      </main>
    </>
  );
}
