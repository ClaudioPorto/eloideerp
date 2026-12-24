import type { ReactNode } from 'react';
import { SiteFooter, SiteHeader } from '../../components/site';

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <SiteHeader />
      <main id="conteudo" tabIndex={-1} className="flex flex-1 flex-col gap-16 pb-16 outline-none">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
