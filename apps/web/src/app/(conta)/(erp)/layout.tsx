import Link from 'next/link';
import type { ReactNode } from 'react';
import { Brand } from '../../../components/brand';
import { MainNav } from '../../../components/main-nav';
import { formatCnpj } from '../../../lib/cnpj';
import { requireWorkspace } from '../../../lib/workspace';

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const { companies, isOwner, capabilities } = await requireWorkspace();
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_1fr]">
      <a
        href="#conteudo"
        className="sr-only rounded-lg bg-acao px-4 py-3 font-semibold text-white focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Ir para o conteúdo
      </a>
      <header className="flex flex-col gap-4 border-b border-areia px-4 py-4 sm:px-6 lg:gap-6 lg:border-r lg:border-b-0 lg:px-4 lg:py-6">
        <Link href="/painel" className="self-start">
          <Brand />
        </Link>
        {companies.map(({ id, legalName, establishments }) =>
          establishments.map(({ id: establishmentId, cnpj, tradeName }) => (
            <p
              key={`${id}-${establishmentId}`}
              className="hidden rounded-lg bg-areia p-3 text-sm wrap-anywhere lg:block"
            >
              <span className="block font-semibold">{tradeName ?? legalName}</span>
              CNPJ {formatCnpj(cnpj)}
            </p>
          )),
        )}
        <MainNav isOwner={isOwner} capabilities={capabilities} />
      </header>
      <main
        id="conteudo"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 outline-none sm:px-6 lg:mx-0 lg:px-10"
      >
        {children}
      </main>
    </div>
  );
}
