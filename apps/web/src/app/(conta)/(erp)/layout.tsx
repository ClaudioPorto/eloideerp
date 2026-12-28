import { CalendarDays, Search } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import eloide from '../../../assets/eloide.webp';
import { Brand } from '../../../components/brand';
import { AreaNav, MainNav } from '../../../components/main-nav';
import { NoticeBell } from '../../../components/notice-bell';
import { SearchForm } from '../../../components/search-form';
import { formatCnpj } from '../../../lib/document';
import { requireWorkspace } from '../../../lib/workspace';

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const { me, companies, isOwner, capabilities } = await requireWorkspace();
  const hasNotices = isOwner && capabilities.includes('FINANCIAL');
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_1fr] print:block">
      <a
        href="#conteudo"
        className="sr-only rounded-lg bg-acao px-4 py-3 font-semibold text-white focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-30"
      >
        Ir para o conteúdo
      </a>
      <header className="flex flex-col bg-painel print:hidden lg:sticky lg:top-0 lg:h-dvh lg:gap-6 lg:overflow-y-auto lg:px-3 lg:pt-6 lg:text-white">
        <div className="flex items-center justify-between px-4 py-3 sm:px-6 lg:px-3 lg:py-0">
          <Link href="/painel" className="outline-offset-4 focus-visible:outline-white">
            <Brand negative />
          </Link>
          {/* Não cabem na barra do rodapé. */}
          <div className="flex items-center gap-1 text-white lg:hidden">
            <Link
              href="/busca"
              aria-label="Buscar"
              className="flex size-11 items-center justify-center rounded-xl focus-visible:outline-white"
            >
              <Search aria-hidden="true" className="size-6" strokeWidth={1.75} />
            </Link>
            {hasNotices && (
              <Link
                href="/agenda"
                aria-label="Agenda"
                className="flex size-11 items-center justify-center rounded-xl focus-visible:outline-white"
              >
                <CalendarDays aria-hidden="true" className="size-6" strokeWidth={1.75} />
              </Link>
            )}
            {hasNotices && (
              <NoticeBell companies={companies} className="focus-visible:outline-white" />
            )}
            <Link
              href="/conta"
              className="flex min-h-11 items-center gap-2 font-medium focus-visible:outline-white"
            >
              <span className="max-sm:sr-only">Conta</span>
              <Avatar name={me.name} />
            </Link>
          </div>
        </div>
        <MainNav isOwner={isOwner} capabilities={capabilities} />
        <Companion />
      </header>
      <div className="flex min-w-0 flex-col">
        <div className="hidden items-center justify-between gap-6 border-b border-areia bg-white px-10 py-3 lg:flex print:hidden">
          <div className="min-w-0">
            {companies.map(({ id, legalName, establishments }) =>
              establishments.map(({ id: establishmentId, cnpj, tradeName }) => (
                <p key={`${id}-${establishmentId}`} className="text-sm wrap-anywhere">
                  <span className="block text-base font-semibold">{tradeName ?? legalName}</span>
                  CNPJ {formatCnpj(cnpj)}
                </p>
              )),
            )}
          </div>
          <SearchForm className="w-full max-w-md" />
          <div className="flex min-w-0 items-center gap-4">
            {hasNotices && <NoticeBell companies={companies} className="hover:bg-primaria-claro" />}
            <p className="flex min-w-0 items-center gap-3 font-medium wrap-anywhere">
              <Avatar name={me.name} />
              {me.name}
            </p>
          </div>
        </div>
        <AreaNav isOwner={isOwner} capabilities={capabilities} />
        <main
          id="conteudo"
          tabIndex={-1}
          className="flex w-full max-w-6xl flex-col has-data-list:max-w-[100rem] gap-6 px-4 pt-6 pb-24 outline-none sm:px-6 lg:px-8 lg:py-8 print:max-w-none print:p-0"
        >
          {children}
        </main>
      </div>
    </div>
  );
}

/** Iniciais do primeiro e do último nome. */
function Avatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words.at(-1) : ''].map((word) => word?.[0] ?? '');
  return (
    <span
      aria-hidden="true"
      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-acao font-semibold text-white uppercase"
    >
      {initials.join('')}
    </span>
  );
}

/** A personagem da marca, só quando sobra altura no menu lateral. */
function Companion() {
  return (
    <div className="relative mt-auto hidden h-44 shrink-0 overflow-hidden rounded-t-2xl bg-white/10 lg:[@media(min-height:46rem)]:block">
      <span
        aria-hidden="true"
        className="absolute -bottom-16 -left-10 size-48 rounded-full bg-destaque"
      />
      <Image src={eloide} alt="" sizes="9rem" className="absolute top-3 -left-3 w-36 max-w-none" />
      <p className="absolute top-8 right-3 w-28 text-sm">
        <span className="block text-lg font-bold">Eloide</span>A sua parceira na gestão do seu
        negócio.
      </p>
    </div>
  );
}
